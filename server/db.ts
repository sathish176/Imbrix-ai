import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const db = new Database(path.join(DATA_DIR, 'imbrix.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS buildings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      building_type TEXT NOT NULL,
      floors INTEGER NOT NULL DEFAULT 3,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rooftops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
      area_sqm REAL NOT NULL,
      material TEXT NOT NULL,
      roof_type TEXT NOT NULL,
      runoff_coeff REAL NOT NULL,
      collection_eff REAL NOT NULL DEFAULT 0.85,
      detection_method TEXT NOT NULL DEFAULT 'manual',
      image_url TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tanks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      capacity_litres REAL NOT NULL,
      current_level_litres REAL NOT NULL,
      min_reserve_pct REAL NOT NULL DEFAULT 15,
      overflow_threshold_pct REAL NOT NULL DEFAULT 92,
      pump_status TEXT NOT NULL DEFAULT 'idle',
      valve_status TEXT NOT NULL DEFAULT 'open',
      auto_optimize INTEGER NOT NULL DEFAULT 1,
      hardware_safety_lock INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS iot_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tank_id INTEGER NOT NULL REFERENCES tanks(id) ON DELETE CASCADE,
      device_uid TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      sensor_type TEXT NOT NULL,
      protocol TEXT NOT NULL DEFAULT 'MQTT',
      firmware TEXT NOT NULL DEFAULT 'ESP32-S3 v2.4.1',
      status TEXT NOT NULL DEFAULT 'online',
      is_demo INTEGER NOT NULL DEFAULT 1,
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sensor_readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id INTEGER NOT NULL REFERENCES iot_devices(id) ON DELETE CASCADE,
      tank_id INTEGER NOT NULL REFERENCES tanks(id) ON DELETE CASCADE,
      water_level_pct REAL NOT NULL,
      inflow_lpm REAL NOT NULL,
      outflow_lpm REAL NOT NULL,
      pressure_kpa REAL NOT NULL,
      rainfall_mm_hr REAL NOT NULL,
      soil_moisture_pct REAL NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rainfall_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
      rainfall_mm REAL NOT NULL,
      intensity_mm_hr REAL NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'DEMO DATA',
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS weather_forecasts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
      forecast_time TEXT NOT NULL,
      horizon TEXT NOT NULL,
      rain_mm REAL NOT NULL,
      rain_probability REAL NOT NULL,
      intensity TEXT NOT NULL,
      model_used TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'DEMO DATA'
    );

    CREATE TABLE IF NOT EXISTS water_consumption (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
      litres_used REAL NOT NULL,
      category TEXT NOT NULL,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS water_quality_readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tank_id INTEGER NOT NULL REFERENCES tanks(id) ON DELETE CASCADE,
      ph REAL NOT NULL,
      turbidity_ntu REAL NOT NULL,
      tds_ppm REAL NOT NULL,
      ec_us_cm REAL NOT NULL,
      temperature_c REAL NOT NULL,
      sensor_health TEXT NOT NULL DEFAULT 'nominal',
      anomaly_flag INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 1,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_predictions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
      prediction_type TEXT NOT NULL,
      model_name TEXT NOT NULL,
      predicted_value REAL NOT NULL,
      confidence REAL NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recommendations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      building_id INTEGER NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      building_id INTEGER REFERENCES buildings(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      severity TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      building_id INTEGER REFERENCES buildings(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      report_type TEXT NOT NULL,
      period TEXT NOT NULL,
      summary_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_tanks_building ON tanks(building_id);
    CREATE INDEX IF NOT EXISTS idx_sensor_readings_tank ON sensor_readings(tank_id, recorded_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(is_read);
  `);

  seedInitialData();
}

function seedInitialData() {
  const bldgCount = (db.prepare('SELECT COUNT(*) as c FROM buildings').get() as { c: number }).c;
  if (bldgCount > 0) return;

  const b1 = Number(
    db
      .prepare(
        `INSERT INTO buildings (name, address, city, lat, lng, building_type, floors)
         VALUES ('Verdant Innovation Wing', '42 Hydro Park Boulevard', 'Coimbatore', 11.0168, 76.9558, 'Commercial Campus', 4)`
      )
      .run().lastInsertRowid
  );

  const b2 = Number(
    db
      .prepare(
        `INSERT INTO buildings (name, address, city, lat, lng, building_type, floors)
         VALUES ('Eco Research Block', 'Avinashi Road Tech Corridor', 'Coimbatore', 11.0615, 77.0928, 'Academic Lab', 5)`
      )
      .run().lastInsertRowid
  );

  const b3 = Number(
    db
      .prepare(
        `INSERT INTO buildings (name, address, city, lat, lng, building_type, floors)
         VALUES ('Bluecrest Residential Towers', '18 Marina Reservoir Lane', 'Chennai', 13.0827, 80.2707, 'Multi-Family Residential', 8)`
      )
      .run().lastInsertRowid
  );

  db.prepare(
    `INSERT INTO rooftops (building_id, area_sqm, material, roof_type, runoff_coeff, collection_eff, detection_method, image_url)
     VALUES (?, 640, 'Concrete', 'Flat Catchment', 0.85, 0.88, 'cv_aerial', '/src/assets/images/sample_rooftop_aerial_1797448795582.jpg')`
  ).run(b1);
  db.prepare(
    `INSERT INTO rooftops (building_id, area_sqm, material, roof_type, runoff_coeff, collection_eff, detection_method)
     VALUES (?, 1180, 'Metal Sheet', 'Sloped Gable', 0.92, 0.90, 'manual')`
  ).run(b2);
  db.prepare(
    `INSERT INTO rooftops (building_id, area_sqm, material, roof_type, runoff_coeff, collection_eff, detection_method)
     VALUES (?, 820, 'Clay Tile', 'Terraced Flat', 0.80, 0.84, 'manual')`
  ).run(b3);

  const t1 = Number(
    db
      .prepare(
        `INSERT INTO tanks (building_id, name, capacity_litres, current_level_litres, min_reserve_pct, overflow_threshold_pct, pump_status, valve_status, auto_optimize)
         VALUES (?, 'Primary Cistern Alpha', 25000, 17850, 15, 92, 'running', 'open', 1)`
      )
      .run(b1).lastInsertRowid
  );

  const t2 = Number(
    db
      .prepare(
        `INSERT INTO tanks (building_id, name, capacity_litres, current_level_litres, min_reserve_pct, overflow_threshold_pct, pump_status, valve_status, auto_optimize)
         VALUES (?, 'Subsurface Recharge Vault', 15000, 9450, 15, 90, 'idle', 'open', 1)`
      )
      .run(b1).lastInsertRowid
  );

  const t3 = Number(
    db
      .prepare(
        `INSERT INTO tanks (building_id, name, capacity_litres, current_level_litres, min_reserve_pct, overflow_threshold_pct, pump_status, valve_status, auto_optimize)
         VALUES (?, 'Research Block Reservoir', 40000, 31200, 20, 92, 'running', 'open', 1)`
      )
      .run(b2).lastInsertRowid
  );

  const t4 = Number(
    db
      .prepare(
        `INSERT INTO tanks (building_id, name, capacity_litres, current_level_litres, min_reserve_pct, overflow_threshold_pct, pump_status, valve_status, auto_optimize)
         VALUES (?, 'Marina Cistern North', 30000, 14100, 15, 90, 'idle', 'open', 1)`
      )
      .run(b3).lastInsertRowid
  );

  const d1 = Number(
    db
      .prepare(
        `INSERT INTO iot_devices (tank_id, device_uid, name, sensor_type, protocol, firmware, status, is_demo)
         VALUES (?, 'ESP32-S3-ALPHA-01', 'Ultrasonic & Flow Array A1', 'ultrasonic_level', 'MQTT', 'ESP32-S3 v2.4.1', 'online', 1)`
      )
      .run(t1).lastInsertRowid
  );
  db.prepare(
    `INSERT INTO iot_devices (tank_id, device_uid, name, sensor_type, protocol, firmware, status, is_demo)
     VALUES (?, 'ESP32-WQ-ALPHA-02', 'Multi-Param Water Quality Node', 'water_quality', 'WebSocket', 'ESP32-S3 v2.4.1', 'online', 1)`
  ).run(t1);
  db.prepare(
    `INSERT INTO iot_devices (tank_id, device_uid, name, sensor_type, protocol, firmware, status, is_demo)
     VALUES (?, 'ESP32-RG-VAULT-03', 'Tipping Bucket Rain Gauge + Soil', 'rain_gauge', 'REST', 'ESP32 v2.1.0', 'online', 1)`
  ).run(t2);
  db.prepare(
    `INSERT INTO iot_devices (tank_id, device_uid, name, sensor_type, protocol, firmware, status, is_demo)
     VALUES (?, 'ESP32-S3-ECO-01', 'Research Vault Pressure Node', 'pressure', 'MQTT', 'ESP32-S3 v2.4.1', 'online', 1)`
  ).run(t3);
  db.prepare(
    `INSERT INTO iot_devices (tank_id, device_uid, name, sensor_type, protocol, firmware, status, is_demo)
     VALUES (?, 'ESP32-MARINA-01', 'Marina Level Transducer', 'ultrasonic_level', 'MQTT', 'ESP32 v2.2.0', 'offline', 1)`
  ).run(t4);

  for (let i = 11; i >= 0; i--) {
    const level = 62 + Math.sin(i * 0.5) * 8 + (11 - i) * 0.8;
    const inflow = i < 5 ? 18.4 + Math.random() * 6 : 6.2 + Math.random() * 3;
    const outflow = 9.5 + Math.random() * 2.5;
    db.prepare(
      `INSERT INTO sensor_readings (device_id, tank_id, water_level_pct, inflow_lpm, outflow_lpm, pressure_kpa, rainfall_mm_hr, soil_moisture_pct, is_demo, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now', ?))`
    ).run(
      d1,
      t1,
      Number(level.toFixed(1)),
      Number(inflow.toFixed(1)),
      Number(outflow.toFixed(1)),
      Number((118 + level * 0.25).toFixed(1)),
      i < 5 ? 14.2 : 2.1,
      46,
      `-${i} hours`
    );
  }

  const rainVals = [18, 22, 34, 68, 92, 118, 134, 125, 148, 210, 165, 54];
  rainVals.forEach((val, idx) => {
    db.prepare(
      `INSERT INTO rainfall_records (building_id, rainfall_mm, intensity_mm_hr, source_type, recorded_at)
       VALUES (?, ?, ?, 'DEMO DATA', datetime('2026-' || printf('%02d', ?) || '-15 10:00:00'))`
    ).run(b1, val, Number((val / 12).toFixed(1)), idx + 1);

    db.prepare(
      `INSERT INTO water_consumption (building_id, litres_used, category, recorded_at)
       VALUES (?, ?, 'irrigation_and_utility', datetime('2026-' || printf('%02d', ?) || '-15 14:00:00'))`
    ).run(b1, 14200 + idx * 320, idx + 1);
  });

  const horizons = [
    { h: '+3h', mm: 12.4, prob: 88, int: 'Moderate', model: 'LSTM-Hydro v3' },
    { h: '+6h', mm: 24.8, prob: 92, int: 'Heavy', model: 'Temporal Fusion Transformer' },
    { h: '+12h', mm: 8.2, prob: 64, int: 'Light', model: 'GRU-Ensemble' },
    { h: '+24h', mm: 4.1, prob: 38, int: 'Drizzle', model: 'XGBoost-Met' },
    { h: '+48h', mm: 16.5, prob: 74, int: 'Moderate', model: 'Temporal Fusion Transformer' },
    { h: '+72h', mm: 31.0, prob: 81, int: 'Heavy', model: 'LSTM-Hydro v3' },
  ];
  horizons.forEach((item, idx) => {
    db.prepare(
      `INSERT INTO weather_forecasts (building_id, forecast_time, horizon, rain_mm, rain_probability, intensity, model_used, source_type)
       VALUES (?, datetime('now', ?), ?, ?, ?, ?, ?, 'DEMO DATA')`
    ).run(b1, `+${(idx + 1) * 3} hours`, item.h, item.mm, item.prob, item.int, item.model);
  });

  db.prepare(
    `INSERT INTO water_quality_readings (tank_id, ph, turbidity_ntu, tds_ppm, ec_us_cm, temperature_c, sensor_health, anomaly_flag, is_demo)
     VALUES (?, 7.18, 2.4, 142, 224, 24.6, 'nominal', 0, 1)`
  ).run(t1);
  db.prepare(
    `INSERT INTO water_quality_readings (tank_id, ph, turbidity_ntu, tds_ppm, ec_us_cm, temperature_c, sensor_health, anomaly_flag, is_demo)
     VALUES (?, 6.95, 3.8, 178, 281, 25.1, 'nominal', 0, 1)`
  ).run(t2);
  db.prepare(
    `INSERT INTO water_quality_readings (tank_id, ph, turbidity_ntu, tds_ppm, ec_us_cm, temperature_c, sensor_health, anomaly_flag, is_demo)
     VALUES (?, 7.05, 1.9, 130, 205, 24.2, 'nominal', 0, 1)`
  ).run(t3);

  db.prepare(
    `INSERT INTO ai_predictions (building_id, prediction_type, model_name, predicted_value, confidence, metadata_json)
     VALUES (?, '24h_harvest_yield', 'Temporal Fusion Transformer', 14820, 0.91, '{"unit":"litres","horizon":"24h"}')`
  ).run(b1);

  db.prepare(
    `INSERT INTO recommendations (building_id, category, title, description, priority)
     VALUES (?, 'optimization', 'Pre-emptive Recharge Transfer Recommended', 'Heavy rainfall (+24.8 mm) forecast in 6 hours. Route 3,500 L from Cistern Alpha to Subsurface Recharge Vault to maintain 30% storm buffer.', 'high')`
  ).run(b1);
  db.prepare(
    `INSERT INTO recommendations (building_id, category, title, description, priority)
     VALUES (?, 'filtration', 'First-Flush Diverter Inspection', 'Initial storm runoff turbidity spiked slightly prior to filtration. Verify vortex screen clearance before peak monsoon band.', 'medium')`
  ).run(b1);

  db.prepare(
    `INSERT INTO notifications (building_id, category, severity, title, message, is_read)
     VALUES (?, 'heavy_rainfall', 'warning', 'Heavy Rainfall Band Approaching (+6h)', 'Temporal Fusion Transformer projects 24.8 mm rainfall over the next 6 hours (92% probability). Buffer capacity active.', 0)`
  ).run(b1);
  db.prepare(
    `INSERT INTO notifications (building_id, category, severity, title, message, is_read)
     VALUES (?, 'ai_recommendation', 'info', 'AI Optimization Window Ready', 'Irrigation scheduled for 05:30 AM using harvested cistern water, saving an estimated 1,240 L of municipal supply.', 0)`
  ).run(b1);

  db.prepare(
    `INSERT INTO reports (building_id, title, report_type, period, summary_json)
     VALUES (?, 'Q4 Rainwater Harvesting & Savings Dossier', 'monthly_harvest', '2026-Q4', '{"harvestedLitres":284500,"savingsUsd":1422,"co2OffsetKg":198}')`
  ).run(b1);

  db.prepare('INSERT OR IGNORE INTO site_settings (key, value) VALUES (?, ?)').run(
    'ai_models',
    JSON.stringify({
      rainfallEnsemble: { lstmWeight: 0.35, tftWeight: 0.40, gruWeight: 0.15, xgboostWeight: 0.10 },
      leakModel: 'IsolationForest + Autoencoder',
      optimizationSolver: 'OR-Tools MILP + Policy Guardrails',
    })
  );
  db.prepare('INSERT OR IGNORE INTO site_settings (key, value) VALUES (?, ?)').run(
    'preferences',
    JSON.stringify({
      language: 'en',
      notificationPrefs: {
        heavyRain: true,
        tankFull: true,
        lowWater: true,
        leakage: true,
        waterQuality: true,
        iotDisconnect: true,
      },
    })
  );

  db.prepare(
    `INSERT INTO chat_messages (role, content)
     VALUES ('assistant', 'Welcome to AquaAI. I am connected to your building telemetry, rooftop catchment profile, and AI rainfall forecasts. Ask me about your current cistern reserve, pump scheduling, or storm readiness.')`
  ).run();
}

export default db;
