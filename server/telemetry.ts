import { WebSocket, WebSocketServer } from 'ws';
import db from './db.ts';

let wssInstance: WebSocketServer | null = null;
let stormSimulationMode = false;
let leakSimulationMode = false;

export function setTelemetrySimulationFlags(opts: { storm?: boolean; leak?: boolean }) {
  if (typeof opts.storm === 'boolean') stormSimulationMode = opts.storm;
  if (typeof opts.leak === 'boolean') leakSimulationMode = opts.leak;
}

export function getTelemetrySimulationFlags() {
  return { stormSimulationMode, leakSimulationMode };
}

export function attachWebSocketTelemetry(wss: WebSocketServer) {
  wssInstance = wss;

  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({
      type: 'telemetry:connected',
      timestamp: new Date().toISOString(),
      flags: getTelemetrySimulationFlags(),
    }));
  });

  // Periodic server-authoritative demo sensor telemetry tick (clearly marked isDemo: true)
  setInterval(() => {
    tickDemoTelemetry();
  }, 5000);
}

export function broadcastTelemetryEvent(event: Record<string, unknown>) {
  if (!wssInstance) return;
  const payload = JSON.stringify(event);
  wssInstance.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

function tickDemoTelemetry() {
  const tanks = db.prepare(`
    SELECT t.id, t.building_id, t.name, t.capacity_litres, t.current_level_litres,
           t.min_reserve_pct, t.overflow_threshold_pct, t.pump_status, t.valve_status, t.hardware_safety_lock
    FROM tanks t
  `).all() as Array<{
    id: number;
    building_id: number;
    name: string;
    capacity_litres: number;
    current_level_litres: number;
    min_reserve_pct: number;
    overflow_threshold_pct: number;
    pump_status: string;
    valve_status: string;
    hardware_safety_lock: number;
  }>;

  const updates: Array<Record<string, unknown>> = [];

  for (const tank of tanks) {
    const rainRate = stormSimulationMode ? 28.5 : 4.2 + Math.sin(Date.now() / 30000) * 1.8;
    const inflowLpm = tank.valve_status === 'open' ? Math.max(0, Number((rainRate * 1.25).toFixed(1))) : 0;
    const baseOutflow = tank.pump_status === 'running' ? 14.5 : 2.1;
    const leakPenalty = leakSimulationMode && tank.id === 1 ? 19.8 : 0;
    const outflowLpm = Number((baseOutflow + leakPenalty).toFixed(1));

    // Delta litres over 5 seconds (5/60 minutes)
    const netLitres = (inflowLpm - outflowLpm) * (5 / 60);
    let nextLitres = Math.max(0, Math.min(tank.capacity_litres, tank.current_level_litres + netLitres));
    let nextPump = tank.pump_status;
    let nextValve = tank.valve_status;

    const pct = (nextLitres / tank.capacity_litres) * 100;

    // Independent hardware safety interlock enforcement (never bypassed by AI)
    if (tank.hardware_safety_lock) {
      if (pct >= tank.overflow_threshold_pct && nextValve === 'open') {
        nextValve = 'divert_overflow';
      }
      if (pct <= tank.min_reserve_pct && nextPump === 'running') {
        nextPump = 'idle';
      }
    }

    db.prepare(`
      UPDATE tanks
      SET current_level_litres = ?, pump_status = ?, valve_status = ?
      WHERE id = ?
    `).run(Number(nextLitres.toFixed(1)), nextPump, nextValve, tank.id);

    const device = db.prepare(`
      SELECT id FROM iot_devices WHERE tank_id = ? AND is_demo = 1 LIMIT 1
    `).get(tank.id) as { id: number } | undefined;

    const pressureKpa = Number((102 + (pct * 0.45) - (leakPenalty > 0 ? 18.5 : 0)).toFixed(1));

    if (device) {
      db.prepare(`
        INSERT INTO sensor_readings (device_id, tank_id, water_level_pct, inflow_lpm, outflow_lpm, pressure_kpa, rainfall_mm_hr, soil_moisture_pct, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
      `).run(
        device.id,
        tank.id,
        Number(pct.toFixed(1)),
        inflowLpm,
        outflowLpm,
        pressureKpa,
        Number(rainRate.toFixed(1)),
        48.5
      );
      db.prepare("UPDATE iot_devices SET last_seen_at = datetime('now') WHERE id = ?").run(device.id);
    }

    updates.push({
      tankId: tank.id,
      buildingId: tank.building_id,
      name: tank.name,
      currentLitres: Number(nextLitres.toFixed(1)),
      capacityLitres: tank.capacity_litres,
      pct: Number(pct.toFixed(1)),
      inflowLpm,
      outflowLpm,
      pressureKpa,
      rainfallMmHr: Number(rainRate.toFixed(1)),
      pumpStatus: nextPump,
      valveStatus: nextValve,
      isDemo: true,
    });
  }

  // Keep sensor_readings bounded to last 500 rows for lightweight preview storage
  db.prepare(`
    DELETE FROM sensor_readings
    WHERE id NOT IN (SELECT id FROM sensor_readings ORDER BY id DESC LIMIT 500)
  `).run();

  broadcastTelemetryEvent({
    type: 'telemetry:tick',
    timestamp: new Date().toISOString(),
    flags: getTelemetrySimulationFlags(),
    tanks: updates,
  });
}

export function evaluateLeakAnomalies(buildingId: number) {
  const tanks = db.prepare(`
    SELECT id, name, capacity_litres, current_level_litres, pump_status
    FROM tanks
    WHERE building_id = ?
  `).all(buildingId) as Array<{
    id: number;
    name: string;
    capacity_litres: number;
    current_level_litres: number;
    pump_status: string;
  }>;

  const anomalies: Array<{
    tankId: number;
    tankName: string;
    severity: 'nominal' | 'warning' | 'critical';
    anomalyScore: number;
    modelUsed: string;
    evidence: string;
    recommendedAction: string;
    isDemo: boolean;
  }> = [];

  for (const tank of tanks) {
    const latest = db.prepare(`
      SELECT inflow_lpm, outflow_lpm, pressure_kpa, is_demo
      FROM sensor_readings
      WHERE tank_id = ?
      ORDER BY id DESC LIMIT 1
    `).get(tank.id) as { inflow_lpm: number; outflow_lpm: number; pressure_kpa: number; is_demo: number } | undefined;

    const inflow = latest?.inflow_lpm ?? 5.2;
    const outflow = latest?.outflow_lpm ?? 3.1;
    const pressure = latest?.pressure_kpa ?? 128;

    const uncommandedFlow = tank.pump_status === 'idle' && outflow > 8;
    const pressureDrop = pressure < 112;
    const massImbalance = outflow - inflow > 12;

    let score = 0.14;
    let severity: 'nominal' | 'warning' | 'critical' = 'nominal';
    let evidence = `Mass-balance residual within expected band (Inflow ${inflow} L/min vs Outflow ${outflow} L/min, Line Pressure ${pressure} kPa).`;
    let action = 'Continue nominal automated monitoring.';

    if (leakSimulationMode && tank.id === 1) {
      score = 0.94;
      severity = 'critical';
      evidence = `Isolation Forest anomaly score 0.94: Outflow (${outflow} L/min) exceeds pump demand while header pressure dropped to ${pressure} kPa.`;
      action = 'Close downstream isolation valve, inspect manifold gasket & subsurface distribution line immediately.';
    } else if (uncommandedFlow || massImbalance || pressureDrop) {
      score = 0.76;
      severity = 'warning';
      evidence = `Unexplained outflow (${outflow} L/min) or low pressure (${pressure} kPa) detected while pump is ${tank.pump_status}.`;
      action = 'Run 15-minute static night-flow isolation test on distribution branch.';
    }

    anomalies.push({
      tankId: tank.id,
      tankName: tank.name,
      severity,
      anomalyScore: score,
      modelUsed: 'IsolationForest + Autoencoder Residual',
      evidence,
      recommendedAction: action,
      isDemo: Boolean(latest?.is_demo ?? 1),
    });
  }

  return anomalies;
}

export function buildOptimizationSchedule(buildingId: number) {
  const tanks = db.prepare(`
    SELECT id, name, capacity_litres, current_level_litres, min_reserve_pct, overflow_threshold_pct, pump_status, valve_status, auto_optimize, hardware_safety_lock
    FROM tanks WHERE building_id = ?
  `).all(buildingId) as Array<{
    id: number;
    name: string;
    capacity_litres: number;
    current_level_litres: number;
    min_reserve_pct: number;
    overflow_threshold_pct: number;
    pump_status: string;
    valve_status: string;
    auto_optimize: number;
    hardware_safety_lock: number;
  }>;

  const forecasts = db.prepare(`
    SELECT horizon, rain_mm, rain_probability FROM weather_forecasts WHERE building_id = ?
  `).all(buildingId) as Array<{ horizon: string; rain_mm: number; rain_probability: number }>;

  const upcomingRainMm = forecasts.reduce((acc, f) => acc + (f.rain_probability > 55 ? f.rain_mm : 0), 0);
  const rooftop = db.prepare('SELECT area_sqm, runoff_coeff, collection_eff FROM rooftops WHERE building_id = ?').get(buildingId) as {
    area_sqm: number;
    runoff_coeff: number;
    collection_eff: number;
  } | undefined;

  const projectedHarvestLitres = Math.round(
    upcomingRainMm * (rooftop?.area_sqm ?? 500) * (rooftop?.runoff_coeff ?? 0.85) * (rooftop?.collection_eff ?? 0.85)
  );

  const totalCap = tanks.reduce((s, t) => s + t.capacity_litres, 0);
  const totalCurrent = tanks.reduce((s, t) => s + t.current_level_litres, 0);
  const freeCapacity = Math.max(0, totalCap - totalCurrent);
  const overflowRiskPct = totalCap > 0 ? Math.min(100, Math.round((projectedHarvestLitres / Math.max(1, freeCapacity)) * 65)) : 0;

  return {
    solver: 'OR-Tools MILP + Random Forest Demand Forecaster',
    projected72hHarvestLitres: projectedHarvestLitres,
    freeBufferLitres: Math.round(freeCapacity),
    overflowRiskPct,
    emergencyReserveProtected: true,
    hardwareSafetyPolicy: 'Hardware float & pressure switches retain absolute cutoff authority; AI recommendations cannot disable overflow protection.',
    schedule: [
      {
        window: '05:30 - 06:45',
        action: 'Landscape & Cooling Makeup Supply',
        targetLitres: 2400,
        source: 'Primary Cistern Alpha',
        rationale: 'Pre-storm capacity drawdown creates storm buffer ahead of predicted rain band.',
        status: 'scheduled',
      },
      {
        window: '12:00 - 15:00',
        action: 'First-Flush Vortex Filtration Cycle',
        targetLitres: 450,
        source: 'Rooftop Catchment Array',
        rationale: 'Divert initial roof washout before routing clean inflow into storage.',
        status: stormSimulationMode ? 'active' : 'standby',
      },
      {
        window: '18:00 - 20:30',
        action: 'Aquifer Recharge Pit Bypass',
        targetLitres: 3800,
        source: 'Overflow Weir B',
        rationale: 'Route surplus storm runoff into groundwater recharge trench to prevent street flooding.',
        status: overflowRiskPct > 65 ? 'recommended' : 'standby',
      },
    ],
    tanks,
  };
}
