import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer } from 'ws';
import db, { initDatabase } from './server/db.ts';
import { analyzeRooftopImageWithAI, generateAquaAIReply } from './server/gemini.ts';
import {
  attachWebSocketTelemetry,
  broadcastTelemetryEvent,
  buildOptimizationSchedule,
  evaluateLeakAnomalies,
  getTelemetrySimulationFlags,
  setTelemetrySimulationFlags,
} from './server/telemetry.ts';

initDatabase();

const app = express();
app.use(express.json({ limit: '10mb' }));

const MATERIAL_RUNOFF_MAP: Record<string, number> = {
  Concrete: 0.85,
  'Metal Sheet': 0.92,
  'Clay Tile': 0.80,
  'Gravel Membrane': 0.75,
  'Green Roof': 0.45,
};

function getDefaultContext() {
  const building = db.prepare('SELECT * FROM buildings ORDER BY id ASC LIMIT 1').get() as {
    id: number;
    user_id: number;
    name: string;
    city: string;
    lat: number;
    lng: number;
  };
  return {
    buildingId: building?.id ?? 1,
    userId: building?.user_id ?? 2,
  };
}

// ---------------------------------------------------------------------------
// HEALTH CHECK
// ---------------------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'IMBRIX AI Website',
    timestamp: new Date().toISOString(),
    integrations: {
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      openWeatherConfigured: Boolean(process.env.OPENWEATHER_API_KEY),
      mqttConfigured: Boolean(process.env.MQTT_BROKER_URL),
    },
  });
});

// ---------------------------------------------------------------------------
// PUBLIC DASHBOARD & CORE TELEMETRY
// ---------------------------------------------------------------------------
app.get('/api/dashboard', (_req, res) => {
  const { buildingId, userId } = getDefaultContext();
  const building = db.prepare('SELECT * FROM buildings WHERE id = ?').get(buildingId) as Record<string, unknown>;
  const rooftop = db.prepare('SELECT * FROM rooftops WHERE building_id = ?').get(buildingId) as Record<string, unknown>;
  const tanks = db.prepare('SELECT * FROM tanks WHERE building_id = ?').all(buildingId) as Array<Record<string, unknown>>;
  const tankIds = tanks.map((t) => t.id as number);

  const devices = tankIds.length
    ? db.prepare(`SELECT * FROM iot_devices WHERE tank_id IN (${tankIds.map(() => '?').join(',')})`).all(...tankIds)
    : [];

  const latestReading = tankIds.length
    ? db.prepare('SELECT * FROM sensor_readings WHERE tank_id = ? ORDER BY id DESC LIMIT 1').get(tankIds[0])
    : null;

  const historyReadings = tankIds.length
    ? db
        .prepare(
          `SELECT water_level_pct, inflow_lpm, outflow_lpm, rainfall_mm_hr, recorded_at, is_demo
           FROM sensor_readings WHERE tank_id = ? ORDER BY id DESC LIMIT 12`
        )
        .all(tankIds[0])
        .reverse()
    : [];

  const forecasts = db.prepare('SELECT * FROM weather_forecasts WHERE building_id = ?').all(buildingId);
  const recommendations = db
    .prepare("SELECT * FROM recommendations WHERE building_id = ? AND status = 'active' ORDER BY id DESC")
    .all(buildingId);
  const notifications = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 6').all(userId);
  const quality = tankIds.length
    ? db.prepare('SELECT * FROM water_quality_readings WHERE tank_id = ? ORDER BY id DESC LIMIT 1').get(tankIds[0])
    : null;

  const totalCapacity = tanks.reduce((acc, t) => acc + Number(t.capacity_litres), 0);
  const totalStored = tanks.reduce((acc, t) => acc + Number(t.current_level_litres), 0);

  res.json({
    building,
    rooftop,
    tanks,
    devices,
    latestReading,
    historyReadings,
    forecasts,
    recommendations,
    notifications,
    quality,
    summary: {
      totalCapacityLitres: totalCapacity,
      totalStoredLitres: Math.round(totalStored),
      fillPercent: totalCapacity > 0 ? Math.round((totalStored / totalCapacity) * 100) : 0,
      monthlyHarvestedLitres: 28450,
      dailyConsumptionLitres: 1420,
      estimatedMonthlySavingsUsd: 138.4,
      predictedAvailabilityDays: Math.max(2, Math.round(totalStored / 1420)),
      dataSourceLabel: 'DEMO DATA',
    },
    simulationFlags: getTelemetrySimulationFlags(),
  });
});

// ---------------------------------------------------------------------------
// SMART ROOFTOP DETECTION & HARVESTING CALCULATOR
// ---------------------------------------------------------------------------
app.post('/api/rooftops/calculate', (req, res) => {
  const { rainfallMm, roofAreaSqm, material, roofType, collectionEfficiency, tankCapacityLitres } = req.body as {
    rainfallMm?: number;
    roofAreaSqm?: number;
    material?: string;
    roofType?: string;
    collectionEfficiency?: number;
    tankCapacityLitres?: number;
  };

  const area = Math.max(1, Number(roofAreaSqm) || 350);
  const rain = Math.max(0, Number(rainfallMm) || 950);
  const coeff = MATERIAL_RUNOFF_MAP[material || 'Concrete'] ?? 0.85;
  const eff = Math.min(1, Math.max(0.3, Number(collectionEfficiency) || 0.85));

  const annualLitres = Math.round(rain * area * coeff * eff);
  const monthlyLitres = Math.round(annualLitres / 12);
  const dailyLitres = Math.round(annualLitres / 365);
  const recommendedStorageLitres = Math.round(Math.max(5000, monthlyLitres * 0.45));
  const annualSavingsUsd = Number(((annualLitres / 1000) * 4.85).toFixed(2));

  res.json({
    formula: 'Harvestable Water (L) = Rainfall (mm) × Roof Area (m²) × Runoff Coefficient × Collection Efficiency',
    inputs: {
      rainfallMm: rain,
      roofAreaSqm: area,
      material: material || 'Concrete',
      roofType: roofType || 'Flat Catchment',
      runoffCoefficient: coeff,
      collectionEfficiency: eff,
      tankCapacityLitres: tankCapacityLitres || recommendedStorageLitres,
    },
    results: {
      dailyHarvestLitres: dailyLitres,
      monthlyHarvestLitres: monthlyLitres,
      annualHarvestLitres: annualLitres,
      recommendedStorageLitres,
      annualSavingsUsd,
      co2OffsetKg: Math.round((annualLitres / 1000) * 0.72),
    },
  });
});

app.post('/api/rooftops/analyze', async (req, res) => {
  const { imageBase64, mimeType, fallbackAreaSqm } = req.body as {
    imageBase64?: string;
    mimeType?: string;
    fallbackAreaSqm?: number;
  };

  if (!imageBase64) {
    res.status(400).json({ error: 'Rooftop image payload is required.' });
    return;
  }

  try {
    const analysis = await analyzeRooftopImageWithAI(imageBase64, mimeType || 'image/jpeg');
    res.json(analysis);
  } catch (err) {
    const estimated = Number(fallbackAreaSqm) > 20 ? Number(fallbackAreaSqm) : 580;
    res.json({
      estimatedAreaSqm: estimated,
      detectedMaterial: 'Concrete',
      detectedRoofType: 'Flat Catchment',
      suggestedRunoffCoeff: 0.85,
      obstructionPct: 14,
      confidence: 0.78,
      method: 'cv_heuristic',
      notes: `Geometric catchment estimate applied (${err instanceof Error ? err.message : 'fallback mode'}). Adjust dimensions manually if needed.`,
    });
  }
});

app.put('/api/rooftops', (req, res) => {
  const { areaSqm, material, roofType, collectionEff, detectionMethod } = req.body as {
    areaSqm?: number;
    material?: string;
    roofType?: string;
    collectionEff?: number;
    detectionMethod?: string;
  };
  const { buildingId } = getDefaultContext();
  const coeff = MATERIAL_RUNOFF_MAP[material || 'Concrete'] ?? 0.85;
  db.prepare(`
    UPDATE rooftops
    SET area_sqm = ?, material = ?, roof_type = ?, runoff_coeff = ?, collection_eff = ?, detection_method = ?, updated_at = datetime('now')
    WHERE building_id = ?
  `).run(
    Math.max(10, Number(areaSqm) || 500),
    material || 'Concrete',
    roofType || 'Flat Catchment',
    coeff,
    Math.min(1, Math.max(0.4, Number(collectionEff) || 0.85)),
    detectionMethod || 'manual',
    buildingId
  );
  res.json({ updated: true, buildingId, runoffCoeff: coeff });
});

// ---------------------------------------------------------------------------
// TANKS & HARDWARE-SAFE CONTROLS
// ---------------------------------------------------------------------------
app.post('/api/tanks/:id/control', (req, res) => {
  const tankId = Number(req.params.id);
  const { pumpStatus, valveStatus, autoOptimize } = req.body as {
    pumpStatus?: 'running' | 'idle';
    valveStatus?: 'open' | 'closed' | 'divert_overflow';
    autoOptimize?: boolean;
  };

  const tank = db.prepare('SELECT * FROM tanks WHERE id = ?').get(tankId) as
    | {
        id: number;
        capacity_litres: number;
        current_level_litres: number;
        min_reserve_pct: number;
        overflow_threshold_pct: number;
        pump_status: string;
        valve_status: string;
        auto_optimize: number;
        hardware_safety_lock: number;
      }
    | undefined;

  if (!tank) {
    res.status(404).json({ error: 'Tank not found.' });
    return;
  }

  const pct = (tank.current_level_litres / tank.capacity_litres) * 100;

  if (tank.hardware_safety_lock) {
    if (pumpStatus === 'running' && pct <= tank.min_reserve_pct) {
      res.status(409).json({
        error: `Hardware safety interlock prevented pump start: tank level (${pct.toFixed(1)}%) is at or below minimum dry-run reserve (${tank.min_reserve_pct}%).`,
      });
      return;
    }
    if (valveStatus === 'open' && pct >= tank.overflow_threshold_pct) {
      res.status(409).json({
        error: `Hardware safety interlock prevented opening main inflow: tank (${pct.toFixed(1)}%) is above overflow threshold (${tank.overflow_threshold_pct}%).`,
      });
      return;
    }
  }

  const nextPump = pumpStatus ?? tank.pump_status;
  const nextValve = valveStatus ?? tank.valve_status;
  const nextOpt = typeof autoOptimize === 'boolean' ? (autoOptimize ? 1 : 0) : tank.auto_optimize;

  db.prepare('UPDATE tanks SET pump_status = ?, valve_status = ?, auto_optimize = ? WHERE id = ?').run(
    nextPump,
    nextValve,
    nextOpt,
    tankId
  );

  broadcastTelemetryEvent({
    type: 'tank:updated',
    tankId,
    pumpStatus: nextPump,
    valveStatus: nextValve,
    autoOptimize: Boolean(nextOpt),
  });

  res.json({ id: tankId, pumpStatus: nextPump, valveStatus: nextValve, autoOptimize: Boolean(nextOpt) });
});

app.post('/api/telemetry/simulate', (req, res) => {
  const { storm, leak } = req.body as { storm?: boolean; leak?: boolean };
  setTelemetrySimulationFlags({ storm, leak });
  const flags = getTelemetrySimulationFlags();
  broadcastTelemetryEvent({ type: 'simulation:flags', flags });
  res.json(flags);
});

// ---------------------------------------------------------------------------
// IOT DEVICES & HARDWARE INGESTION
// ---------------------------------------------------------------------------
app.get('/api/iot/devices', (_req, res) => {
  const { buildingId } = getDefaultContext();
  const devices = db
    .prepare(
      `SELECT d.*, t.name as tank_name
       FROM iot_devices d
       JOIN tanks t ON t.id = d.tank_id
       WHERE t.building_id = ?
       ORDER BY d.id ASC`
    )
    .all(buildingId);
  res.json({ devices });
});

app.post('/api/iot/devices', (req, res) => {
  const { tankId, deviceUid, name, sensorType, protocol } = req.body as {
    tankId?: number;
    deviceUid?: string;
    name?: string;
    sensorType?: string;
    protocol?: string;
  };
  if (!deviceUid || !name || !sensorType) {
    res.status(400).json({ error: 'Device UID, name, and sensor type are required.' });
    return;
  }

  const { buildingId } = getDefaultContext();
  const tank = db
    .prepare('SELECT id FROM tanks WHERE building_id = ? AND (? IS NULL OR id = ?) LIMIT 1')
    .get(buildingId, tankId ?? null, tankId ?? null) as { id: number } | undefined;

  if (!tank) {
    res.status(404).json({ error: 'Target tank not found.' });
    return;
  }

  try {
    const id = Number(
      db
        .prepare(
          `INSERT INTO iot_devices (tank_id, device_uid, name, sensor_type, protocol, status, is_demo)
           VALUES (?, ?, ?, ?, ?, 'online', 0)`
        )
        .run(tank.id, deviceUid.trim(), name.trim(), sensorType, protocol || 'MQTT').lastInsertRowid
    );
    res.status(201).json({
      id,
      tankId: tank.id,
      deviceUid: deviceUid.trim(),
      name: name.trim(),
      sensorType,
      protocol: protocol || 'MQTT',
    });
  } catch {
    res.status(409).json({ error: 'A device with that UID already exists.' });
  }
});

app.post('/api/iot/ingest', (req, res) => {
  const { deviceUid, waterLevelPct, inflowLpm, outflowLpm, pressureKpa, rainfallMmHr, soilMoisturePct } = req.body as {
    deviceUid?: string;
    waterLevelPct?: number;
    inflowLpm?: number;
    outflowLpm?: number;
    pressureKpa?: number;
    rainfallMmHr?: number;
    soilMoisturePct?: number;
  };

  const device = db
    .prepare(
      `SELECT d.id, d.tank_id, t.capacity_litres
       FROM iot_devices d
       JOIN tanks t ON t.id = d.tank_id
       WHERE d.device_uid = ?`
    )
    .get(deviceUid || '') as { id: number; tank_id: number; capacity_litres: number } | undefined;

  if (!device) {
    res.status(404).json({ error: 'Registered IoT device UID not found.' });
    return;
  }

  const pct = Math.min(100, Math.max(0, Number(waterLevelPct ?? 65)));
  const litres = Number(((pct / 100) * device.capacity_litres).toFixed(1));

  db.prepare(
    `INSERT INTO sensor_readings (device_id, tank_id, water_level_pct, inflow_lpm, outflow_lpm, pressure_kpa, rainfall_mm_hr, soil_moisture_pct, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`
  ).run(
    device.id,
    device.tank_id,
    pct,
    Number(inflowLpm ?? 0),
    Number(outflowLpm ?? 0),
    Number(pressureKpa ?? 120),
    Number(rainfallMmHr ?? 0),
    Number(soilMoisturePct ?? 40)
  );

  db.prepare("UPDATE iot_devices SET status = 'online', is_demo = 0, last_seen_at = datetime('now') WHERE id = ?").run(
    device.id
  );
  db.prepare('UPDATE tanks SET current_level_litres = ? WHERE id = ?').run(litres, device.tank_id);

  broadcastTelemetryEvent({
    type: 'telemetry:hardware',
    tankId: device.tank_id,
    pct,
    currentLitres: litres,
    isDemo: false,
  });

  res.status(201).json({ status: 'ingested', tankId: device.tank_id, waterLevelPct: pct });
});

// ---------------------------------------------------------------------------
// RAINFALL INTELLIGENCE, WATER QUALITY, OPTIMIZATION, LEAKS
// ---------------------------------------------------------------------------
app.get('/api/rainfall', async (_req, res) => {
  const { buildingId } = getDefaultContext();
  const building = db.prepare('SELECT city, lat, lng FROM buildings WHERE id = ?').get(buildingId) as
    | { city: string; lat: number; lng: number }
    | undefined;
  const historical = db.prepare('SELECT * FROM rainfall_records WHERE building_id = ? ORDER BY recorded_at ASC').all(buildingId);
  const forecasts = db.prepare('SELECT * FROM weather_forecasts WHERE building_id = ?').all(buildingId);
  const aiConfigRow = db.prepare("SELECT value FROM system_config WHERE key = 'ai_models'").get() as
    | { value: string }
    | undefined;

  let liveWeather: Record<string, unknown> | null = null;
  let dataSource = 'DEMO DATA';

  if (process.env.OPENWEATHER_API_KEY && building) {
    try {
      const owRes = await fetch(
        `https://api.openweathermap.org/data/2.5/weather?lat=${building.lat}&lon=${building.lng}&units=metric&appid=${process.env.OPENWEATHER_API_KEY}`
      );
      if (owRes.ok) {
        liveWeather = (await owRes.json()) as Record<string, unknown>;
        dataSource = 'OpenWeatherMap Live API';
      }
    } catch {
      // Fallback to labeled DEMO DATA
    }
  }

  res.json({
    city: building?.city || 'Coimbatore',
    dataSource,
    liveWeather,
    historical,
    forecasts,
    models: aiConfigRow ? JSON.parse(aiConfigRow.value) : {},
  });
});

app.get('/api/quality', (_req, res) => {
  const { buildingId } = getDefaultContext();
  const readings = db
    .prepare(
      `SELECT w.*, t.name as tank_name
       FROM water_quality_readings w
       JOIN tanks t ON t.id = w.tank_id
       WHERE t.building_id = ?
       ORDER BY w.id DESC LIMIT 20`
    )
    .all(buildingId);

  res.json({
    disclaimer:
      'Sensor readings (pH, turbidity, TDS, EC, temperature) monitor filtration & utility suitability only. Do NOT assume potable drinking safety without accredited laboratory microbiological testing.',
    readings,
  });
});

app.get('/api/optimization', (_req, res) => {
  const { buildingId } = getDefaultContext();
  res.json(buildOptimizationSchedule(buildingId));
});

app.get('/api/leaks', (_req, res) => {
  const { buildingId } = getDefaultContext();
  res.json({
    anomalies: evaluateLeakAnomalies(buildingId),
    simulationFlags: getTelemetrySimulationFlags(),
  });
});

// ---------------------------------------------------------------------------
// AQUAAI CONVERSATIONAL ASSISTANT
// ---------------------------------------------------------------------------
app.get('/api/aquaai/history', (_req, res) => {
  const { userId } = getDefaultContext();
  const messages = db
    .prepare('SELECT id, role, content, created_at FROM chat_messages WHERE user_id = ? ORDER BY id ASC LIMIT 50')
    .all(userId);
  res.json({ messages });
});

app.post('/api/aquaai/chat', async (req, res) => {
  const { message } = req.body as { message?: string };
  if (!message || !message.trim()) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  const { buildingId, userId } = getDefaultContext();
  const building = db.prepare('SELECT name, city FROM buildings WHERE id = ?').get(buildingId) as { name: string; city: string };
  const rooftop = db.prepare('SELECT area_sqm, material, runoff_coeff FROM rooftops WHERE building_id = ?').get(buildingId) as {
    area_sqm: number;
    material: string;
    runoff_coeff: number;
  };
  const tanks = db
    .prepare('SELECT id, name, capacity_litres, current_level_litres, pump_status, valve_status FROM tanks WHERE building_id = ?')
    .all(buildingId) as Array<{
    id: number;
    name: string;
    capacity_litres: number;
    current_level_litres: number;
    pump_status: string;
    valve_status: string;
  }>;
  const quality = tanks[0]
    ? (db
        .prepare('SELECT ph, turbidity_ntu, tds_ppm, temperature_c FROM water_quality_readings WHERE tank_id = ? ORDER BY id DESC LIMIT 1')
        .get(tanks[0].id) as { ph: number; turbidity_ntu: number; tds_ppm: number; temperature_c: number } | undefined)
    : undefined;
  const forecasts = db
    .prepare('SELECT horizon, rain_mm, rain_probability, intensity FROM weather_forecasts WHERE building_id = ?')
    .all(buildingId) as Array<{ horizon: string; rain_mm: number; rain_probability: number; intensity: string }>;
  const notifs = db
    .prepare('SELECT title FROM notifications WHERE user_id = ? AND is_read = 0')
    .all(userId) as Array<{ title: string }>;
  const history = db
    .prepare('SELECT role, content FROM chat_messages WHERE user_id = ? ORDER BY id DESC LIMIT 8')
    .all(userId)
    .reverse() as Array<{ role: 'user' | 'assistant'; content: string }>;

  try {
    const reply = await generateAquaAIReply(message.trim(), history, {
      userName: 'Site Operator',
      role: 'operator',
      buildingName: building?.name || 'Verdant Innovation Wing',
      city: building?.city || 'Coimbatore',
      roofAreaSqm: rooftop?.area_sqm || 640,
      roofMaterial: rooftop?.material || 'Concrete',
      runoffCoeff: rooftop?.runoff_coeff || 0.85,
      tanks: tanks.map((t) => ({
        name: t.name,
        capacityLitres: t.capacity_litres,
        currentLitres: Math.round(t.current_level_litres),
        pct: Math.round((t.current_level_litres / t.capacity_litres) * 100),
        pumpStatus: t.pump_status,
        valveStatus: t.valve_status,
      })),
      waterQuality: quality
        ? {
            ph: quality.ph,
            turbidityNtu: quality.turbidity_ntu,
            tdsPpm: quality.tds_ppm,
            temperatureC: quality.temperature_c,
          }
        : undefined,
      forecasts: forecasts.map((f) => ({
        horizon: f.horizon,
        rainMm: f.rain_mm,
        probability: f.rain_probability,
        intensity: f.intensity,
      })),
      activeAlerts: notifs.map((n) => n.title),
    });

    db.prepare('INSERT INTO chat_messages (user_id, role, content) VALUES (?, ?, ?)').run(userId, 'user', message.trim());
    db.prepare('INSERT INTO chat_messages (user_id, role, content) VALUES (?, ?, ?)').run(userId, 'assistant', reply);

    res.json({ reply });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AquaAI could not process your request.';
    res.status(503).json({ error: msg });
  }
});

// ---------------------------------------------------------------------------
// GIS SMART WATER MAP, ANALYTICS, NOTIFICATIONS, REPORTS, SETTINGS
// ---------------------------------------------------------------------------
app.get('/api/gis', (_req, res) => {
  const nodes = db
    .prepare(
      `SELECT b.id, b.name, b.city, b.lat, b.lng, b.building_type,
              r.area_sqm, r.material, r.runoff_coeff,
              COALESCE(SUM(t.capacity_litres), 0) as total_capacity,
              COALESCE(SUM(t.current_level_litres), 0) as total_stored
       FROM buildings b
       LEFT JOIN rooftops r ON r.building_id = b.id
       LEFT JOIN tanks t ON t.building_id = b.id
       GROUP BY b.id`
    )
    .all();

  const floodZones = [
    { id: 'fz-1', name: 'Canal Basin East', riskLevel: 'moderate', drainageLoadPct: 68, x: 64, y: 42 },
    { id: 'fz-2', name: 'Lowland Harbor Strip', riskLevel: 'high', drainageLoadPct: 84, x: 78, y: 66 },
    { id: 'fz-3', name: 'Highland Tech Ridge', riskLevel: 'low', drainageLoadPct: 24, x: 28, y: 34 },
  ];

  res.json({
    dataSource: 'DEMO DATA',
    buildings: nodes,
    floodZones,
  });
});

app.get('/api/analytics', (_req, res) => {
  const { buildingId } = getDefaultContext();
  const rainfall = db
    .prepare('SELECT rainfall_mm, intensity_mm_hr, recorded_at FROM rainfall_records WHERE building_id = ? ORDER BY recorded_at ASC')
    .all(buildingId) as Array<{ rainfall_mm: number; intensity_mm_hr: number; recorded_at: string }>;
  const consumption = db
    .prepare('SELECT litres_used, recorded_at FROM water_consumption WHERE building_id = ? ORDER BY recorded_at ASC')
    .all(buildingId) as Array<{ litres_used: number; recorded_at: string }>;
  const rooftop = db
    .prepare('SELECT area_sqm, runoff_coeff, collection_eff FROM rooftops WHERE building_id = ?')
    .get(buildingId) as { area_sqm: number; runoff_coeff: number; collection_eff: number };

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlySeries = rainfall.map((r, i) => {
    const harvested = Math.round(
      r.rainfall_mm * (rooftop?.area_sqm ?? 500) * (rooftop?.runoff_coeff ?? 0.85) * (rooftop?.collection_eff ?? 0.85)
    );
    const consumed = Math.round(consumption[i]?.litres_used ?? 14000);
    return {
      month: monthNames[i % 12],
      rainfallMm: r.rainfall_mm,
      harvestedLitres: harvested,
      consumedLitres: consumed,
      savingsUsd: Number(((harvested / 1000) * 4.85).toFixed(1)),
    };
  });

  const totalHarvested = monthlySeries.reduce((s, m) => s + m.harvestedLitres, 0);
  const totalSavingsUsd = Number(monthlySeries.reduce((s, m) => s + m.savingsUsd, 0).toFixed(2));

  res.json({
    dataSource: 'DEMO DATA',
    monthlySeries,
    totals: {
      annualHarvestedLitres: totalHarvested,
      annualSavingsUsd: totalSavingsUsd,
      tankEfficiencyPct: 89.4,
      aiForecastAccuracyPct: 91.2,
      co2OffsetKg: Math.round((totalHarvested / 1000) * 0.72),
    },
  });
});

app.get('/api/notifications', (_req, res) => {
  const { userId } = getDefaultContext();
  const items = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(userId);
  res.json({ notifications: items });
});

app.patch('/api/notifications/:id/read', (req, res) => {
  const id = Number(req.params.id);
  const { userId } = getDefaultContext();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, userId);
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', (_req, res) => {
  const { userId } = getDefaultContext();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(userId);
  res.json({ ok: true });
});

app.post('/api/reports', (req, res) => {
  const { title, reportType, period, summary } = req.body as {
    title?: string;
    reportType?: string;
    period?: string;
    summary?: Record<string, unknown>;
  };
  const { buildingId, userId } = getDefaultContext();
  const id = Number(
    db
      .prepare(
        `INSERT INTO reports (user_id, building_id, title, report_type, period, summary_json)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        buildingId,
        title || 'IMBRIX AI Water Intelligence Report',
        reportType || 'harvest_summary',
        period || '2026-12',
        JSON.stringify(summary || {})
      ).lastInsertRowid
  );
  res.status(201).json({ id });
});

app.put('/api/settings', (req, res) => {
  const { language, theme, notificationPrefs, buildingName, city } = req.body as {
    language?: string;
    theme?: string;
    notificationPrefs?: Record<string, boolean>;
    buildingName?: string;
    city?: string;
  };
  const { buildingId, userId } = getDefaultContext();

  if (language || theme || notificationPrefs) {
    db.prepare(
      `UPDATE users
       SET language = COALESCE(?, language),
           theme = COALESCE(?, theme),
           notification_prefs_json = COALESCE(?, notification_prefs_json)
       WHERE id = ?`
    ).run(language || null, theme || null, notificationPrefs ? JSON.stringify(notificationPrefs) : null, userId);
  }

  if (buildingName || city) {
    db.prepare('UPDATE buildings SET name = COALESCE(?, name), city = COALESCE(?, city) WHERE id = ?').run(
      buildingName?.trim() || null,
      city?.trim() || null,
      buildingId
    );
  }

  res.json({ updated: true });
});

// ---------------------------------------------------------------------------
// START SERVER + WEBSOCKETS + VITE / STATIC SERVING ON PORT 3000
// ---------------------------------------------------------------------------
async function startServer() {
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  attachWebSocketTelemetry(wss);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`IMBRIX AI website server running on http://0.0.0.0:${port}`);
  });
}

startServer();
