import { jsPDF } from 'jspdf';
import {
  Activity,
  AlertTriangle,
  Calculator,
  CloudRain,
  Cpu,
  Download,
  Droplets,
  FileText,
  MapPin,
  Plus,
  Scan,
  ShieldAlert,
  Sparkles,
  Upload,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import type { DashboardResponse, ForecastItem, IoTDeviceInfo, WaterQualityReading } from '../types';

export type IntelligenceModuleTab = 'rainfall' | 'rooftop' | 'iot' | 'optimization' | 'gis' | 'analytics';

interface IntelligenceHubProps {
  dashboard: DashboardResponse | null;
  onRefreshDashboard: () => void;
  initialTab?: IntelligenceModuleTab;
}

export const IntelligenceHub: React.FC<IntelligenceHubProps> = ({
  dashboard,
  onRefreshDashboard,
  initialTab = 'rainfall',
}) => {
  const [activeTab, setActiveTab] = useState<IntelligenceModuleTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Rainfall state
  const [rainfallData, setRainfallData] = useState<{
    city: string;
    dataSource: string;
    historical: Array<{ rainfall_mm: number; intensity_mm_hr: number; recorded_at: string }>;
    forecasts: ForecastItem[];
    models: { rainfallEnsemble?: Record<string, number> };
  } | null>(null);
  const [horizonFilter, setHorizonFilter] = useState<'hourly' | 'daily' | 'weekly'>('hourly');

  // Rooftop & Calculator state
  const [areaSqm, setAreaSqm] = useState<string>(String(dashboard?.rooftop?.area_sqm ?? 640));
  const [rainfallMm, setRainfallMm] = useState<string>('950');
  const [material, setMaterial] = useState<string>(dashboard?.rooftop?.material ?? 'Concrete');
  const [roofType, setRoofType] = useState<string>(dashboard?.rooftop?.roof_type ?? 'Flat Catchment');
  const [efficiency, setEfficiency] = useState<string>(String(dashboard?.rooftop?.collection_eff ?? 0.88));
  const [calcResult, setCalcResult] = useState<{
    formula: string;
    results: {
      dailyHarvestLitres: number;
      monthlyHarvestLitres: number;
      annualHarvestLitres: number;
      recommendedStorageLitres: number;
      annualSavingsUsd: number;
      co2OffsetKg: number;
    };
  } | null>(null);
  const [previewImg, setPreviewImg] = useState<string>('/src/assets/images/sample_rooftop_aerial_1797448795582.jpg');
  const [visionResult, setVisionResult] = useState<{
    estimatedAreaSqm: number;
    detectedMaterial: string;
    detectedRoofType: string;
    suggestedRunoffCoeff: number;
    obstructionPct: number;
    confidence: number;
    notes: string;
    method: string;
  } | null>(null);
  const [analyzingRoof, setAnalyzingRoof] = useState(false);
  const [roofSavedMsg, setRoofSavedMsg] = useState<string | null>(null);

  // IoT & Quality state
  const [devices, setDevices] = useState<IoTDeviceInfo[]>([]);
  const [qualityReadings, setQualityReadings] = useState<WaterQualityReading[]>([]);
  const [qualityDisclaimer, setQualityDisclaimer] = useState<string>('');
  const [newDeviceUid, setNewDeviceUid] = useState('');
  const [newDeviceName, setNewDeviceName] = useState('');
  const [newSensorType, setNewSensorType] = useState('ultrasonic_level');
  const [newProtocol, setNewProtocol] = useState('MQTT');
  const [iotMsg, setIotMsg] = useState<string | null>(null);

  // Optimization & Leaks state
  const [optData, setOptData] = useState<{
    solver: string;
    projected72hHarvestLitres: number;
    freeBufferLitres: number;
    overflowRiskPct: number;
    hardwareSafetyPolicy: string;
    schedule: Array<{
      window: string;
      action: string;
      targetLitres: number;
      source: string;
      rationale: string;
      status: string;
    }>;
  } | null>(null);
  const [leaks, setLeaks] = useState<
    Array<{
      tankId: number;
      tankName: string;
      severity: string;
      anomalyScore: number;
      modelUsed: string;
      evidence: string;
      recommendedAction: string;
      isDemo: boolean;
    }>
  >([]);
  const [simFlags, setSimFlags] = useState<{ stormSimulationMode: boolean; leakSimulationMode: boolean }>({
    stormSimulationMode: false,
    leakSimulationMode: false,
  });

  // GIS state
  const [gisData, setGisData] = useState<{
    dataSource: string;
    buildings: Array<{
      id: number;
      name: string;
      city: string;
      lat: number;
      lng: number;
      building_type: string;
      area_sqm: number;
      material: string;
      total_capacity: number;
      total_stored: number;
    }>;
    floodZones: Array<{
      id: string;
      name: string;
      riskLevel: string;
      drainageLoadPct: number;
      x: number;
      y: number;
    }>;
  } | null>(null);
  const [selectedGisBuildingId, setSelectedGisBuildingId] = useState<number | null>(null);

  // Analytics state
  const [analyticsData, setAnalyticsData] = useState<{
    dataSource: string;
    monthlySeries: Array<{
      month: string;
      rainfallMm: number;
      harvestedLitres: number;
      consumedLitres: number;
      savingsUsd: number;
    }>;
    totals: {
      annualHarvestedLitres: number;
      annualSavingsUsd: number;
      tankEfficiencyPct: number;
      aiForecastAccuracyPct: number;
      co2OffsetKg: number;
    };
  } | null>(null);

  useEffect(() => {
    if (activeTab === 'rainfall') {
      api.get<typeof rainfallData>('/api/rainfall').then(setRainfallData).catch(() => {});
    } else if (activeTab === 'rooftop') {
      runHarvestCalculation();
    } else if (activeTab === 'iot') {
      api.get<{ devices: IoTDeviceInfo[] }>('/api/iot/devices').then((r) => setDevices(r.devices)).catch(() => {});
      api
        .get<{ disclaimer: string; readings: WaterQualityReading[] }>('/api/quality')
        .then((r) => {
          setQualityDisclaimer(r.disclaimer);
          setQualityReadings(r.readings);
        })
        .catch(() => {});
    } else if (activeTab === 'optimization') {
      api.get<typeof optData>('/api/optimization').then(setOptData).catch(() => {});
      api
        .get<{ anomalies: typeof leaks; simulationFlags: typeof simFlags }>('/api/leaks')
        .then((r) => {
          setLeaks(r.anomalies);
          setSimFlags(r.simulationFlags);
        })
        .catch(() => {});
    } else if (activeTab === 'gis') {
      api.get<typeof gisData>('/api/gis').then(setGisData).catch(() => {});
    } else if (activeTab === 'analytics') {
      api.get<typeof analyticsData>('/api/analytics').then(setAnalyticsData).catch(() => {});
    }
  }, [activeTab]);

  const runHarvestCalculation = async () => {
    try {
      const res = await api.post<typeof calcResult>('/api/rooftops/calculate', {
        rainfallMm: Number(rainfallMm),
        roofAreaSqm: Number(areaSqm),
        material,
        roofType,
        collectionEfficiency: Number(efficiency),
      });
      setCalcResult(res);
    } catch {
      // ignore
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreviewImg(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzeRoofImage = async () => {
    setAnalyzingRoof(true);
    setVisionResult(null);
    try {
      let dataUrl = previewImg;
      if (!previewImg.startsWith('data:')) {
        const resp = await fetch(previewImg);
        const blob = await resp.blob();
        dataUrl = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.readAsDataURL(blob);
        });
      }
      const res = await api.post<NonNullable<typeof visionResult>>('/api/rooftops/analyze', {
        imageBase64: dataUrl,
        mimeType: 'image/jpeg',
        fallbackAreaSqm: Number(areaSqm) || 640,
      });
      setVisionResult(res);
      setAreaSqm(String(Math.round(res.estimatedAreaSqm)));
      setMaterial(res.detectedMaterial);
      setRoofType(res.detectedRoofType);
    } catch {
      // ignore
    } finally {
      setAnalyzingRoof(false);
    }
  };

  const handleSaveRooftop = async () => {
    setRoofSavedMsg(null);
    await api.put('/api/rooftops', {
      areaSqm: Number(areaSqm),
      material,
      roofType,
      collectionEff: Number(efficiency),
      detectionMethod: visionResult ? visionResult.method : 'manual',
    });
    setRoofSavedMsg('Rooftop catchment parameters saved to building profile.');
    onRefreshDashboard();
    runHarvestCalculation();
  };

  const handleRegisterDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setIotMsg(null);
    try {
      await api.post('/api/iot/devices', {
        deviceUid: newDeviceUid,
        name: newDeviceName,
        sensorType: newSensorType,
        protocol: newProtocol,
      });
      setNewDeviceUid('');
      setNewDeviceName('');
      setIotMsg('ESP32 sensor node registered. Use POST /api/iot/ingest to publish live readings.');
      const r = await api.get<{ devices: IoTDeviceInfo[] }>('/api/iot/devices');
      setDevices(r.devices);
      onRefreshDashboard();
    } catch (err) {
      setIotMsg(err instanceof Error ? err.message : 'Failed to register device.');
    }
  };

  const handleToggleSimulation = async (field: 'storm' | 'leak') => {
    const next = await api.post<typeof simFlags>('/api/telemetry/simulate', {
      [field]: field === 'storm' ? !simFlags.stormSimulationMode : !simFlags.leakSimulationMode,
    });
    setSimFlags(next);
    const leakRes = await api.get<{ anomalies: typeof leaks; simulationFlags: typeof simFlags }>('/api/leaks');
    setLeaks(leakRes.anomalies);
    const optRes = await api.get<typeof optData>('/api/optimization');
    setOptData(optRes);
    onRefreshDashboard();
  };

  const handleDownloadPdf = async () => {
    if (!analyticsData) return;
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text('IMBRIX AI — Rainwater Harvesting & Intelligence Report', 14, 20);
    doc.setFontSize(10);
    doc.text(`Building: ${dashboard?.building?.name || 'Smart Property'} (${dashboard?.building?.city || 'Coimbatore'})`, 14, 30);
    doc.text(`Generated: ${new Date().toLocaleString()} · Source: ${analyticsData.dataSource}`, 14, 36);

    doc.setFontSize(12);
    doc.text('Annual Performance Summary', 14, 48);
    doc.setFontSize(10);
    doc.text(`- Annual Harvested Water: ${analyticsData.totals.annualHarvestedLitres.toLocaleString()} L`, 14, 56);
    doc.text(`- Estimated Water Cost Savings: $${analyticsData.totals.annualSavingsUsd.toLocaleString()}`, 14, 62);
    doc.text(`- Tank Utilization Efficiency: ${analyticsData.totals.tankEfficiencyPct}%`, 14, 68);
    doc.text(`- AI Rainfall Forecast Accuracy: ${analyticsData.totals.aiForecastAccuracyPct}%`, 14, 74);
    doc.text(`- Estimated Carbon Offset: ${analyticsData.totals.co2OffsetKg} kg CO2e`, 14, 80);

    doc.setFontSize(12);
    doc.text('Monthly Breakdown', 14, 94);
    doc.setFontSize(9);
    let y = 102;
    analyticsData.monthlySeries.forEach((m) => {
      doc.text(
        `${m.month}: Rainfall ${m.rainfallMm} mm | Harvested ${m.harvestedLitres.toLocaleString()} L | Consumed ${m.consumedLitres.toLocaleString()} L | Savings $${m.savingsUsd}`,
        14,
        y
      );
      y += 6;
    });

    doc.save('IMBRIX-AI-Water-Intelligence-Report.pdf');
    await api.post('/api/reports', {
      title: `Hydrological Report (${new Date().toISOString().slice(0, 10)})`,
      reportType: 'annual_analytics',
      period: '2026',
      summary: analyticsData.totals,
    }).catch(() => {});
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs text-slate-400">Hydrological Intelligence Suite</div>
          <h1 className="font-display mt-1 text-2xl font-bold text-white sm:text-3xl">
            AI Forecasting, Catchment & Telemetry
          </h1>
        </div>

        {/* Segmented Module Switcher */}
        <div className="flex flex-wrap gap-1 rounded-xl border border-cyan-400/15 bg-[#0D223B] p-1">
          {[
            { id: 'rainfall', label: 'Rainfall AI', icon: CloudRain },
            { id: 'rooftop', label: 'Rooftop & Calc', icon: Calculator },
            { id: 'iot', label: 'IoT & Quality', icon: Cpu },
            { id: 'optimization', label: 'Optimize & Leaks', icon: Activity },
            { id: 'gis', label: 'GIS & Flood', icon: MapPin },
            { id: 'analytics', label: 'Analytics & PDF', icon: FileText },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as IntelligenceModuleTab)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === t.id
                    ? 'bg-[#123A58] text-[#00D9FF]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. AI RAINFALL INTELLIGENCE */}
      {activeTab === 'rainfall' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5">
            <div>
              <div className="text-xs text-slate-400">
                Location: {rainfallData?.city || 'Coimbatore'} · Source: {rainfallData?.dataSource || 'DEMO DATA'}
              </div>
              <h2 className="font-display mt-1 text-lg font-semibold text-white">
                Multi-Model Ensemble Rainfall Forecast
              </h2>
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#071426] p-1">
              {(['hourly', 'daily', 'weekly'] as const).map((h) => (
                <button
                  key={h}
                  onClick={() => setHorizonFilter(h)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize ${
                    horizonFilter === h ? 'bg-[#123A58] text-[#00D9FF]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {h}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-6">
            {(rainfallData?.forecasts || []).map((f) => (
              <div key={f.id} className="rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-4">
                <div className="font-mono text-xs text-cyan-300">{f.horizon}</div>
                <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-white">{f.rain_mm} mm</div>
                <div className="mt-1 text-xs text-slate-300">{f.intensity} · {f.rain_probability}% prob</div>
                <div className="mt-2 border-t border-white/10 pt-2 text-[11px] text-slate-400">{f.model_used}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5 lg:col-span-8">
              <h3 className="font-display text-base font-semibold text-white">
                Seasonal Historical Rainfall Trend ({horizonFilter === 'weekly' ? '52-Week Seasonal Curve' : 'Annual Monthly Profile'})
              </h3>
              <p className="text-xs text-slate-400">Clearly labeled historical baseline ({rainfallData?.dataSource || 'DEMO DATA'})</p>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={(rainfallData?.historical || []).map((h, idx) => ({
                      label: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][idx % 12],
                      rainfall: h.rainfall_mm,
                      intensity: h.intensity_mm_hr,
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
                    <YAxis stroke="#94A3B8" fontSize={11} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#071426', border: '1px solid rgba(0,217,255,0.25)', borderRadius: '8px' }}
                    />
                    <Line type="monotone" dataKey="rainfall" name="Rainfall (mm)" stroke="#00D9FF" strokeWidth={2.5} dot={{ r: 3 }} />
                    <Line type="monotone" dataKey="intensity" name="Intensity (mm/hr)" stroke="#00D69A" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5 lg:col-span-4">
              <h3 className="font-display text-base font-semibold text-white">AI Model Architecture</h3>
              <p className="text-xs text-slate-400">Active forecasting ensemble weights configured in backend</p>
              <div className="space-y-2.5 pt-2 text-xs">
                {[
                  { name: 'Temporal Fusion Transformer', weight: rainfallData?.models?.rainfallEnsemble?.tftWeight ?? 0.4, role: 'Multi-horizon storm peaks' },
                  { name: 'LSTM Hydro Network', weight: rainfallData?.models?.rainfallEnsemble?.lstmWeight ?? 0.35, role: 'Sequential rain accumulation' },
                  { name: 'GRU Ensemble', weight: rainfallData?.models?.rainfallEnsemble?.gruWeight ?? 0.15, role: 'Short-term intensity shifts' },
                  { name: 'XGBoost Meteorological', weight: rainfallData?.models?.rainfallEnsemble?.xgboostWeight ?? 0.1, role: 'Barometric & humidity features' },
                ].map((m) => (
                  <div key={m.name} className="rounded-lg border border-white/10 bg-[#071426] p-3">
                    <div className="flex items-center justify-between font-medium text-white">
                      <span>{m.name}</span>
                      <span className="font-mono tabular-nums text-cyan-300">{Math.round(m.weight * 100)}%</span>
                    </div>
                    <div className="mt-1 text-slate-400">{m.role}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. SMART ROOFTOP DETECTION & CALCULATOR */}
      {activeTab === 'rooftop' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Rooftop Vision Detection */}
          <div className="space-y-4 rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5 lg:col-span-5">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Smart Rooftop Vision Detection</h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Upload an aerial rooftop photo or analyze the sample survey orthophoto to estimate catchment geometry.
              </p>
            </div>

            <div className="overflow-hidden rounded-lg border border-cyan-400/20 bg-[#071426]">
              <img
                src={previewImg}
                alt="Rooftop aerial survey"
                referrerPolicy="no-referrer"
                className="h-52 w-full object-cover"
              />
            </div>

            <div className="flex flex-wrap gap-2.5">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-[#123A58]/70 px-3.5 py-2 text-xs font-medium text-cyan-100 hover:bg-[#123A58]">
                <Upload className="h-3.5 w-3.5" />
                Upload Rooftop Photo
                <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
              </label>

              <button
                type="button"
                onClick={handleAnalyzeRoofImage}
                disabled={analyzingRoof}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#00D9FF] to-[#00D69A] px-4 py-2 text-xs font-semibold text-[#071426] hover:opacity-90 disabled:opacity-50"
              >
                <Scan className="h-3.5 w-3.5" />
                {analyzingRoof ? 'Analyzing Geometry...' : 'Detect Rooftop Area'}
              </button>
            </div>

            {visionResult && (
              <div className="space-y-2 rounded-lg border border-[#00D69A]/35 bg-[#071426] p-4 text-xs">
                <div className="flex items-center justify-between font-semibold text-[#00D69A]">
                  <span>Detection Complete ({visionResult.method === 'gemini_vision' ? 'Gemini Vision AI' : 'Geometric CV Fallback'})</span>
                  <span className="font-mono tabular-nums">{Math.round(visionResult.confidence * 100)}% conf</span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 text-slate-300">
                  <div>Estimated Area: <span className="font-mono font-semibold text-white">{visionResult.estimatedAreaSqm} m²</span></div>
                  <div>Material: <span className="font-semibold text-white">{visionResult.detectedMaterial}</span></div>
                  <div>Obstructions: <span className="font-mono text-white">{visionResult.obstructionPct}%</span></div>
                  <div>Runoff Coeff: <span className="font-mono text-white">{visionResult.suggestedRunoffCoeff}</span></div>
                </div>
                <p className="text-slate-400">{visionResult.notes}</p>
              </div>
            )}
          </div>

          {/* Right: Harvesting Calculator */}
          <div className="space-y-5 rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5 lg:col-span-7">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Rainwater Harvesting Potential Calculator</h3>
              <p className="mt-0.5 font-mono text-[11px] text-cyan-300">
                Harvestable Water (L) = Rainfall (mm) × Roof Area (m²) × Runoff Coefficient × Collection Efficiency
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-300">Roof Area (m²)</label>
                <input
                  type="number"
                  value={areaSqm}
                  onChange={(e) => setAreaSqm(e.target.value)}
                  className="w-full rounded-lg border border-cyan-400/20 bg-[#071426] px-3 py-2 font-mono text-sm text-white focus:border-[#00D9FF] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Annual Rainfall (mm)</label>
                <input
                  type="number"
                  value={rainfallMm}
                  onChange={(e) => setRainfallMm(e.target.value)}
                  className="w-full rounded-lg border border-cyan-400/20 bg-[#071426] px-3 py-2 font-mono text-sm text-white focus:border-[#00D9FF] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Roof Material</label>
                <select
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                  className="w-full rounded-lg border border-cyan-400/20 bg-[#071426] px-3 py-2 text-sm text-white focus:border-[#00D9FF] focus:outline-none"
                >
                  <option value="Concrete">Concrete (0.85)</option>
                  <option value="Metal Sheet">Metal Sheet (0.92)</option>
                  <option value="Clay Tile">Clay Tile (0.80)</option>
                  <option value="Gravel Membrane">Gravel Membrane (0.75)</option>
                  <option value="Green Roof">Green Roof (0.45)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">Collection Efficiency (0.4 – 1.0)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.4"
                  max="1"
                  value={efficiency}
                  onChange={(e) => setEfficiency(e.target.value)}
                  className="w-full rounded-lg border border-cyan-400/20 bg-[#071426] px-3 py-2 font-mono text-sm text-white focus:border-[#00D9FF] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                onClick={runHarvestCalculation}
                className="rounded-lg bg-gradient-to-r from-[#00D9FF] to-[#00D69A] px-5 py-2 text-xs font-semibold text-[#071426] hover:opacity-90"
              >
                Calculate Yield
              </button>
              <button
                onClick={handleSaveRooftop}
                className="rounded-lg border border-cyan-400/30 bg-[#123A58]/70 px-5 py-2 text-xs font-medium text-cyan-100 hover:bg-[#123A58]"
              >
                Save to Building Profile
              </button>
            </div>

            {roofSavedMsg && (
              <div className="rounded-lg border border-[#00D69A]/40 bg-[#00D69A]/10 px-3 py-2 text-xs text-[#7AF5CF]">
                {roofSavedMsg}
              </div>
            )}

            {calcResult && (
              <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-4 sm:grid-cols-3">
                <div className="rounded-lg border border-white/10 bg-[#071426] p-3">
                  <div className="text-xs text-slate-400">Daily Harvesting</div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                    {calcResult.results.dailyHarvestLitres.toLocaleString()} L
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#071426] p-3">
                  <div className="text-xs text-slate-400">Monthly Harvesting</div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-cyan-300">
                    {calcResult.results.monthlyHarvestLitres.toLocaleString()} L
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#071426] p-3">
                  <div className="text-xs text-slate-400">Annual Harvesting</div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#00D69A]">
                    {calcResult.results.annualHarvestLitres.toLocaleString()} L
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#071426] p-3">
                  <div className="text-xs text-slate-400">Recommended Tank</div>
                  <div className="mt-1 font-mono text-base font-semibold tabular-nums text-white">
                    {calcResult.results.recommendedStorageLitres.toLocaleString()} L
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#071426] p-3">
                  <div className="text-xs text-slate-400">Potential Annual Savings</div>
                  <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[#00D69A]">
                    ${calcResult.results.annualSavingsUsd.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#071426] p-3">
                  <div className="text-xs text-slate-400">CO₂ Offset</div>
                  <div className="mt-1 font-mono text-base font-semibold tabular-nums text-white">
                    {calcResult.results.co2OffsetKg.toLocaleString()} kg
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. IOT & WATER QUALITY */}
      {activeTab === 'iot' && (
        <div className="space-y-6">
          {qualityDisclaimer && (
            <div className="flex items-start gap-3 rounded-xl border border-[#FFAA33]/40 bg-[#FFAA33]/10 p-4 text-xs text-[#FFD18C]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-semibold">Water Quality Advisory</div>
                <p className="mt-0.5">{qualityDisclaimer}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Water Quality Readings */}
            <div className="rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5 lg:col-span-7">
              <h3 className="font-display text-base font-semibold text-white">Water Quality Sensor Telemetry</h3>
              <p className="text-xs text-slate-400">pH, Turbidity, TDS, Electrical Conductivity, Temperature & Sensor Health</p>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400">
                      <th className="py-2 pr-3">Tank</th>
                      <th className="py-2 pr-3 text-right">pH</th>
                      <th className="py-2 pr-3 text-right">Turbidity</th>
                      <th className="py-2 pr-3 text-right">TDS</th>
                      <th className="py-2 pr-3 text-right">EC</th>
                      <th className="py-2 pr-3 text-right">Temp</th>
                      <th className="py-2 text-right">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono tabular-nums">
                    {qualityReadings.map((q) => (
                      <tr key={q.id} className="hover:bg-white/5">
                        <td className="py-2.5 pr-3 font-sans font-medium text-white">{q.tank_name || `Tank #${q.tank_id}`}</td>
                        <td className="py-2.5 pr-3 text-right text-cyan-300">{q.ph}</td>
                        <td className="py-2.5 pr-3 text-right text-white">{q.turbidity_ntu} NTU</td>
                        <td className="py-2.5 pr-3 text-right text-white">{q.tds_ppm} ppm</td>
                        <td className="py-2.5 pr-3 text-right text-slate-300">{q.ec_us_cm} µS</td>
                        <td className="py-2.5 pr-3 text-right text-slate-300">{q.temperature_c}°C</td>
                        <td className="py-2.5 text-right font-sans text-slate-400">{q.is_demo ? 'DEMO DATA' : 'Hardware'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Register ESP32 Node */}
            <div className="rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5 lg:col-span-5">
              <h3 className="font-display text-base font-semibold text-white">Register ESP32 / Sensor Node</h3>
              <p className="mt-0.5 text-xs text-slate-400">Supports MQTT, WebSockets, and REST (/api/iot/ingest)</p>

              <form onSubmit={handleRegisterDevice} className="mt-4 space-y-3">
                <input
                  type="text"
                  required
                  value={newDeviceUid}
                  onChange={(e) => setNewDeviceUid(e.target.value)}
                  placeholder="Device UID (e.g. ESP32-S3-ROOF-09)"
                  className="w-full rounded-lg border border-cyan-400/20 bg-[#071426] px-3 py-2 font-mono text-xs text-white focus:border-[#00D9FF] focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={newDeviceName}
                  onChange={(e) => setNewDeviceName(e.target.value)}
                  placeholder="Node Name (e.g. North Gutter Ultrasonic)"
                  className="w-full rounded-lg border border-cyan-400/20 bg-[#071426] px-3 py-2 text-xs text-white focus:border-[#00D9FF] focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={newSensorType}
                    onChange={(e) => setNewSensorType(e.target.value)}
                    className="rounded-lg border border-cyan-400/20 bg-[#071426] px-3 py-2 text-xs text-white"
                  >
                    <option value="ultrasonic_level">Ultrasonic Level</option>
                    <option value="rain_gauge">Rain Gauge</option>
                    <option value="flow_meter">Flow Meter</option>
                    <option value="pressure">Pressure Sensor</option>
                    <option value="water_quality">pH / Turbidity / TDS</option>
                    <option value="soil_moisture">Soil Moisture</option>
                  </select>
                  <select
                    value={newProtocol}
                    onChange={(e) => setNewProtocol(e.target.value)}
                    className="rounded-lg border border-cyan-400/20 bg-[#071426] px-3 py-2 text-xs text-white"
                  >
                    <option value="MQTT">MQTT</option>
                    <option value="WebSocket">WebSocket</option>
                    <option value="REST">REST HTTP</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-[#00D9FF] to-[#00D69A] py-2 text-xs font-semibold text-[#071426]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Register Hardware Node
                </button>
              </form>

              {iotMsg && <div className="mt-3 text-xs text-[#00D69A]">{iotMsg}</div>}
            </div>
          </div>

          {/* Connected Devices Table */}
          <div className="rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5">
            <h3 className="font-display text-base font-semibold text-white">Connected IoT Fleet</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400">
                    <th className="py-2 pr-3">Device UID</th>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Sensor Type</th>
                    <th className="py-2 pr-3">Protocol</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Telemetry Mode</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {devices.map((d) => (
                    <tr key={d.id} className="hover:bg-white/5">
                      <td className="py-2.5 pr-3 font-mono text-cyan-300">{d.device_uid}</td>
                      <td className="py-2.5 pr-3 font-medium text-white">{d.name}</td>
                      <td className="py-2.5 pr-3 text-slate-300">{d.sensor_type}</td>
                      <td className="py-2.5 pr-3 font-mono text-slate-300">{d.protocol}</td>
                      <td className="py-2.5 pr-3">
                        <span className={d.status === 'online' ? 'text-[#00D69A]' : 'text-[#FF4D5A]'}>
                          {d.status === 'online' ? 'Online' : 'Offline'}
                        </span>
                      </td>
                      <td className="py-2.5 text-right text-slate-400">{d.is_demo ? 'DEMO DATA' : 'Hardware Live'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 4. AI OPTIMIZATION & LEAK DETECTION */}
      {activeTab === 'optimization' && (
        <div className="space-y-6">
          {/* Simulation Scenario Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5">
            <div>
              <div className="text-xs text-slate-400">Interactive Telemetry Stress Testing · DEMO DATA</div>
              <h3 className="font-display mt-0.5 text-base font-semibold text-white">
                AI Optimization Engine & Leak Anomaly Diagnostics
              </h3>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                onClick={() => handleToggleSimulation('storm')}
                className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                  simFlags.stormSimulationMode
                    ? 'border-[#00D9FF] bg-[#00D9FF]/20 text-[#00D9FF]'
                    : 'border-white/15 bg-[#071426] text-slate-300 hover:border-cyan-400/40'
                }`}
              >
                {simFlags.stormSimulationMode ? 'Disable Storm Inflow' : 'Simulate Heavy Rainstorm'}
              </button>
              <button
                onClick={() => handleToggleSimulation('leak')}
                className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                  simFlags.leakSimulationMode
                    ? 'border-[#FF4D5A] bg-[#FF4D5A]/20 text-[#FF8C94]'
                    : 'border-white/15 bg-[#071426] text-slate-300 hover:border-[#FF4D5A]/50'
                }`}
              >
                {simFlags.leakSimulationMode ? 'Clear Simulated Leak' : 'Simulate Pipe Leak Anomaly'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Optimization Schedule */}
            <div className="space-y-4 rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5 lg:col-span-6">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-base font-semibold text-white">Automated Distribution Schedule</h4>
                <Sparkles className="h-4 w-4 text-[#00D69A]" />
              </div>
              <p className="text-xs text-slate-400">Solver: {optData?.solver || 'OR-Tools MILP'}</p>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border border-white/10 bg-[#071426] p-3">
                  <div className="text-slate-400">72h Projected Yield</div>
                  <div className="mt-1 font-mono text-base font-bold tabular-nums text-[#00D69A]">
                    {(optData?.projected72hHarvestLitres ?? 0).toLocaleString()} L
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#071426] p-3">
                  <div className="text-slate-400">Free Buffer</div>
                  <div className="mt-1 font-mono text-base font-bold tabular-nums text-white">
                    {(optData?.freeBufferLitres ?? 0).toLocaleString()} L
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#071426] p-3">
                  <div className="text-slate-400">Overflow Risk</div>
                  <div className="mt-1 font-mono text-base font-bold tabular-nums text-cyan-300">
                    {optData?.overflowRiskPct ?? 0}%
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                {(optData?.schedule || []).map((item) => (
                  <div key={item.window} className="rounded-lg border border-white/10 bg-[#071426] p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-cyan-300">{item.window}</span>
                      <span className="font-medium uppercase text-[#00D69A]">{item.status}</span>
                    </div>
                    <div className="mt-1 font-semibold text-white">
                      {item.action} ({item.targetLitres.toLocaleString()} L)
                    </div>
                    <p className="mt-1 text-slate-400">{item.rationale}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-cyan-400/20 bg-[#071426] p-3 text-[11px] text-slate-300">
                {optData?.hardwareSafetyPolicy}
              </div>
            </div>

            {/* Leak Detection */}
            <div className="space-y-4 rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5 lg:col-span-6">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-base font-semibold text-white">AI Leak Anomaly Detection</h4>
                <AlertTriangle className="h-4 w-4 text-[#FFAA33]" />
              </div>
              <p className="text-xs text-slate-400">Isolation Forest + Autoencoder Mass-Balance Residual</p>

              <div className="space-y-3">
                {leaks.map((l) => (
                  <div key={l.tankId} className="rounded-lg border border-white/10 bg-[#071426] p-4 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{l.tankName}</span>
                      <span
                        className={`font-mono font-semibold uppercase ${
                          l.severity === 'critical'
                            ? 'text-[#FF4D5A]'
                            : l.severity === 'warning'
                              ? 'text-[#FFAA33]'
                              : 'text-[#00D69A]'
                        }`}
                      >
                        {l.severity} · Score {l.anomalyScore}
                      </span>
                    </div>
                    <p className="mt-2 leading-relaxed text-slate-300">{l.evidence}</p>
                    <div className="mt-2 border-t border-white/10 pt-2 text-cyan-200">
                      Recommended Action: {l.recommendedAction}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. GIS SMART WATER MAP & FLOOD INTELLIGENCE */}
      {activeTab === 'gis' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="relative overflow-hidden rounded-xl border border-cyan-400/20 bg-[#071426] lg:col-span-8">
            <img
              src="/src/assets/images/gis_terrain_basemap_1797448795935.jpg"
              alt="GIS Smart Water Map Basemap"
              referrerPolicy="no-referrer"
              className="h-[460px] w-full object-cover opacity-85"
            />

            {/* Flood Drainage Risk Overlays (Neighborhood Level — separated from tank overflow) */}
            {(gisData?.floodZones || []).map((fz) => (
              <div
                key={fz.id}
                style={{ left: `${fz.x}%`, top: `${fz.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-lg border border-white/20 bg-[#071426]/90 px-2.5 py-1.5 text-[11px]"
              >
                <div
                  className={`font-semibold ${
                    fz.riskLevel === 'high'
                      ? 'text-[#FF4D5A]'
                      : fz.riskLevel === 'moderate'
                        ? 'text-[#FFAA33]'
                        : 'text-[#00D69A]'
                  }`}
                >
                  {fz.name}
                </div>
                <div className="font-mono text-slate-300">Drainage Load {fz.drainageLoadPct}%</div>
              </div>
            ))}

            {/* Building Catchment Markers */}
            {(gisData?.buildings || []).map((b, i) => {
              const positions = [
                { left: '34%', top: '48%' },
                { left: '52%', top: '30%' },
                { left: '72%', top: '54%' },
              ];
              const pos = positions[i % positions.length];
              const pct = b.total_capacity > 0 ? Math.round((b.total_stored / b.total_capacity) * 100) : 0;

              return (
                <button
                  key={b.id}
                  onClick={() => setSelectedGisBuildingId(b.id)}
                  style={{ left: pos.left, top: pos.top }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-lg border px-3 py-1.5 text-left text-xs transition-transform hover:scale-105 ${
                    selectedGisBuildingId === b.id
                      ? 'border-[#00D9FF] bg-[#123A58] text-white'
                      : 'border-cyan-400/40 bg-[#071426]/95 text-cyan-100'
                  }`}
                >
                  <div className="font-semibold">{b.name}</div>
                  <div className="font-mono text-[11px] text-[#00D69A]">
                    {pct}% Stored · {b.area_sqm} m²
                  </div>
                </button>
              );
            })}

            <div className="border-t border-white/10 bg-[#0D223B]/95 px-4 py-2.5 text-xs text-slate-300">
              {gisData?.dataSource || 'DEMO DATA'} · Click a building marker to inspect rooftop potential and tank reserve.
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5 lg:col-span-4">
            <h3 className="font-display text-base font-semibold text-white">Flood & Overflow Intelligence</h3>
            <p className="text-xs text-slate-400">
              Tank overflow protection operates independently from neighborhood stormwater drainage forecasting.
            </p>

            <div className="space-y-3">
              {(gisData?.buildings || []).map((b) => {
                const pct = b.total_capacity > 0 ? Math.round((b.total_stored / b.total_capacity) * 100) : 0;
                return (
                  <div
                    key={b.id}
                    className={`rounded-lg border p-3.5 text-xs ${
                      selectedGisBuildingId === b.id
                        ? 'border-[#00D9FF] bg-[#123A58]/50'
                        : 'border-white/10 bg-[#071426]'
                    }`}
                  >
                    <div className="font-semibold text-white">{b.name}</div>
                    <div className="mt-0.5 text-slate-400">
                      {b.city} · {b.building_type}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-slate-200">
                      <span>Roof: {b.area_sqm} m²</span>
                      <span>Fill: {pct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 6. ANALYTICS & PDF REPORTS */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5">
            <div>
              <div className="text-xs text-slate-400">Annual Environmental & Hydrological Impact · {analyticsData?.dataSource || 'DEMO DATA'}</div>
              <h3 className="font-display mt-0.5 text-lg font-semibold text-white">Harvesting Efficiency & Water Savings</h3>
            </div>
            <button
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#00D9FF] to-[#00D69A] px-4 py-2 text-xs font-semibold text-[#071426] hover:opacity-90"
            >
              <Download className="h-4 w-4" />
              Download PDF Report
            </button>
          </div>

          {analyticsData && (
            <>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                <div className="rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-4">
                  <div className="text-xs text-slate-400">Annual Harvested</div>
                  <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[#00D9FF]">
                    {analyticsData.totals.annualHarvestedLitres.toLocaleString()} L
                  </div>
                </div>
                <div className="rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-4">
                  <div className="text-xs text-slate-400">Annual Savings</div>
                  <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[#00D69A]">
                    ${analyticsData.totals.annualSavingsUsd.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-4">
                  <div className="text-xs text-slate-400">Tank Efficiency</div>
                  <div className="mt-1 font-mono text-xl font-bold tabular-nums text-white">
                    {analyticsData.totals.tankEfficiencyPct}%
                  </div>
                </div>
                <div className="rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-4">
                  <div className="text-xs text-slate-400">AI Forecast Accuracy</div>
                  <div className="mt-1 font-mono text-xl font-bold tabular-nums text-white">
                    {analyticsData.totals.aiForecastAccuracyPct}%
                  </div>
                </div>
                <div className="rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-4">
                  <div className="text-xs text-slate-400">CO₂ Offset</div>
                  <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[#75E7FF]">
                    {analyticsData.totals.co2OffsetKg} kg
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5">
                <h4 className="font-display text-base font-semibold text-white">Monthly Harvested vs Consumed Volume (Litres)</h4>
                <div className="mt-4 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analyticsData.monthlySeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="month" stroke="#94A3B8" fontSize={11} />
                      <YAxis stroke="#94A3B8" fontSize={11} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#071426', border: '1px solid rgba(0,217,255,0.25)', borderRadius: '8px' }}
                      />
                      <Bar dataKey="harvestedLitres" name="Harvested (L)" fill="#00D9FF" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="consumedLitres" name="Consumed (L)" fill="#00D69A" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
