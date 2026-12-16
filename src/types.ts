export type UserRole = 'super_admin' | 'user';

export interface UserProfile {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  status: string;
  email_verified: boolean;
  language?: string;
  theme?: 'dark' | 'light';
  notificationPrefs?: Record<string, boolean>;
}

export interface BuildingInfo {
  id: number;
  user_id: number;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  building_type: string;
  floors: number;
}

export interface RooftopInfo {
  id: number;
  building_id: number;
  area_sqm: number;
  material: string;
  roof_type: string;
  runoff_coeff: number;
  collection_eff: number;
  detection_method: string;
  image_url?: string;
}

export interface TankInfo {
  id: number;
  building_id: number;
  name: string;
  capacity_litres: number;
  current_level_litres: number;
  min_reserve_pct: number;
  overflow_threshold_pct: number;
  pump_status: 'running' | 'idle';
  valve_status: 'open' | 'closed' | 'divert_overflow';
  auto_optimize: number;
  hardware_safety_lock: number;
}

export interface IoTDeviceInfo {
  id: number;
  tank_id: number;
  tank_name?: string;
  device_uid: string;
  name: string;
  sensor_type: string;
  protocol: string;
  firmware: string;
  status: string;
  is_demo: number;
  last_seen_at: string;
}

export interface SensorReading {
  water_level_pct: number;
  inflow_lpm: number;
  outflow_lpm: number;
  pressure_kpa: number;
  rainfall_mm_hr: number;
  soil_moisture_pct: number;
  is_demo: number;
  recorded_at: string;
}

export interface ForecastItem {
  id: number;
  forecast_time: string;
  horizon: string;
  rain_mm: number;
  rain_probability: number;
  intensity: string;
  model_used: string;
  source_type: string;
}

export interface WaterQualityReading {
  id: number;
  tank_id: number;
  tank_name?: string;
  ph: number;
  turbidity_ntu: number;
  tds_ppm: number;
  ec_us_cm: number;
  temperature_c: number;
  sensor_health: string;
  anomaly_flag: number;
  is_demo: number;
  recorded_at: string;
}

export interface RecommendationItem {
  id: number;
  category: string;
  title: string;
  description: string;
  priority: string;
  status: string;
}

export interface NotificationItem {
  id: number;
  category: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

export interface DashboardResponse {
  building: BuildingInfo;
  rooftop: RooftopInfo;
  tanks: TankInfo[];
  devices: IoTDeviceInfo[];
  latestReading: SensorReading | null;
  historyReadings: SensorReading[];
  forecasts: ForecastItem[];
  recommendations: RecommendationItem[];
  notifications: NotificationItem[];
  quality: WaterQualityReading | null;
  summary: {
    totalCapacityLitres: number;
    totalStoredLitres: number;
    fillPercent: number;
    monthlyHarvestedLitres: number;
    dailyConsumptionLitres: number;
    estimatedMonthlySavingsUsd: number;
    predictedAvailabilityDays: number;
    dataSourceLabel: string;
  };
  simulationFlags: {
    stormSimulationMode: boolean;
    leakSimulationMode: boolean;
  };
}

export interface LiveTankTick {
  tankId: number;
  buildingId: number;
  name: string;
  currentLitres: number;
  capacityLitres: number;
  pct: number;
  inflowLpm: number;
  outflowLpm: number;
  pressureKpa: number;
  rainfallMmHr: number;
  pumpStatus: 'running' | 'idle';
  valveStatus: 'open' | 'closed' | 'divert_overflow';
  isDemo: boolean;
}
