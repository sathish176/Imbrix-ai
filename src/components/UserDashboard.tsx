import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Calculator,
  CloudRain,
  Cpu,
  Droplets,
  MapPin,
  Power,
  ShieldAlert,
  Wifi,
} from 'lucide-react';
import React, { useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../lib/api';
import type { DashboardResponse, LiveTankTick } from '../types';
import type { IntelligenceModuleTab } from './IntelligenceHub';
import { CircularProgressRing, LiquidTankGauge } from './LiquidTankGauge';

interface UserDashboardProps {
  data: DashboardResponse | null;
  liveTanks: Record<number, LiveTankTick>;
  wsConnected: boolean;
  onRefresh: () => void;
  onNavigateTab: (tab: 'intelligence' | 'twin' | 'aquaai' | 'settings', subTab?: IntelligenceModuleTab) => void;
}

export const UserDashboard: React.FC<UserDashboardProps> = ({
  data,
  liveTanks,
  wsConnected,
  onRefresh,
  onNavigateTab,
}) => {
  const [busyTankId, setBusyTankId] = useState<number | null>(null);
  const [controlMsg, setControlMsg] = useState<string | null>(null);

  if (!data) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="h-32 animate-pulse rounded-xl border border-cyan-400/10 bg-[#0D223B]/60" />
        ))}
      </div>
    );
  }

  const handleTogglePump = async (tankId: number, currentPump: 'running' | 'idle') => {
    setBusyTankId(tankId);
    setControlMsg(null);
    try {
      await api.post(`/api/tanks/${tankId}/control`, {
        pumpStatus: currentPump === 'running' ? 'idle' : 'running',
      });
      onRefresh();
    } catch (err) {
      setControlMsg(err instanceof Error ? err.message : 'Hardware interlock blocked action.');
    } finally {
      setBusyTankId(null);
    }
  };

  const handleToggleValve = async (tankId: number, currentValve: 'open' | 'closed' | 'divert_overflow') => {
    setBusyTankId(tankId);
    setControlMsg(null);
    try {
      await api.post(`/api/tanks/${tankId}/control`, {
        valveStatus: currentValve === 'open' ? 'divert_overflow' : 'open',
      });
      onRefresh();
    } catch (err) {
      setControlMsg(err instanceof Error ? err.message : 'Hardware interlock blocked action.');
    } finally {
      setBusyTankId(null);
    }
  };

  const chartData = data.historyReadings.map((r, i) => ({
    time: r.recorded_at ? r.recorded_at.slice(11, 16) : `T-${12 - i}`,
    inflow: r.inflow_lpm,
    outflow: r.outflow_lpm,
    levelPct: r.water_level_pct,
  }));

  const onlineCount = data.devices.filter((d) => d.status === 'online').length;
  const nextForecast = data.forecasts[0];

  const platformModules: Array<{
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    subTab: IntelligenceModuleTab;
  }> = [
    {
      title: 'AI Rainfall Intelligence',
      subtitle: 'LSTM, GRU, XGBoost & TFT storm inflow forecasts',
      icon: CloudRain,
      subTab: 'rainfall',
    },
    {
      title: 'Rooftop Vision & Calculator',
      subtitle: 'Aerial roof detection & exact litre yield estimator',
      icon: Calculator,
      subTab: 'rooftop',
    },
    {
      title: 'IoT & Water Quality',
      subtitle: 'ESP32 telemetry, pH, turbidity, TDS & EC screening',
      icon: Cpu,
      subTab: 'iot',
    },
    {
      title: 'GIS Flood & Optimization',
      subtitle: 'Catchment map, leak anomalies & MILP pump schedule',
      icon: MapPin,
      subTab: 'gis',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Website Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-cyan-400/20 bg-[#0D223B]">
        <img
          src="/src/assets/images/hero_smart_rainwater_city_1797448795444.jpg"
          alt="IMBRIX AI Smart Rainwater Harvesting Campus"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#071426] via-[#071426]/85 to-[#071426]/45" />

        {/* Subtle animated rain streaks */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {[14, 32, 51, 72, 88].map((leftPct, i) => (
            <div
              key={leftPct}
              className="animate-rain absolute top-0 h-20 w-px bg-gradient-to-b from-transparent via-cyan-300/35 to-transparent"
              style={{ left: `${leftPct}%`, animationDelay: `${i * 0.35}s` }}
            />
          ))}
        </div>

        <div className="relative z-10 flex flex-col justify-between gap-6 p-6 sm:p-8 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <div className="text-xs text-cyan-300">
              {data.building?.name} · {data.building?.city} · {data.summary.dataSourceLabel}
            </div>
            <h1 className="font-display mt-2 text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Intelligence That Turns Rain Into Resources.
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-200">
              Explore live rainwater catchment telemetry, AI storm forecasting, rooftop yield detection, an interactive
              3D Digital Twin, GIS flood mapping, and AquaAI hydrological guidance—open directly with zero sign-in.
            </p>

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                onClick={() => onNavigateTab('twin')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#00D9FF] to-[#00D69A] px-4 py-2.5 text-xs font-semibold text-[#071426] hover:opacity-90"
              >
                Open 3D Digital Twin
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => onNavigateTab('intelligence', 'rooftop')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-[#071426]/80 px-4 py-2.5 text-xs font-medium text-cyan-100 hover:bg-[#123A58]"
              >
                Launch Harvesting Calculator
              </button>
              <button
                onClick={() => onNavigateTab('intelligence', 'analytics')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#071426]/70 px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                Analytics & PDF Reports
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-cyan-400/25 bg-[#071426]/85 px-3.5 py-2 text-xs text-slate-200 shrink-0">
            <Wifi className={`h-3.5 w-3.5 ${wsConnected ? 'text-[#00D69A]' : 'text-[#FFAA33]'}`} />
            <span>{wsConnected ? 'Live Telemetry Stream' : 'Reconnecting Stream'}</span>
          </div>
        </div>
      </section>

      {/* Direct Access Module Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {platformModules.map((mod) => {
          const Icon = mod.icon;
          return (
            <button
              key={mod.title}
              onClick={() => onNavigateTab('intelligence', mod.subTab)}
              className="group flex flex-col justify-between rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-4 text-left transition-colors hover:border-[#00D9FF]/50 hover:bg-[#123A58]/50"
            >
              <div className="flex items-center justify-between">
                <Icon className="h-5 w-5 text-[#00D9FF]" />
                <ArrowUpRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-cyan-300" />
              </div>
              <div className="mt-3">
                <div className="font-display text-sm font-semibold text-white">{mod.title}</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">{mod.subtitle}</p>
              </div>
            </button>
          );
        })}
      </div>

      {controlMsg && (
        <div className="flex items-center gap-2.5 rounded-lg border border-[#FFAA33]/40 bg-[#FFAA33]/10 px-4 py-3 text-xs text-[#FFD18C]">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{controlMsg}</span>
        </div>
      )}

      {/* 4 Circular Progress KPI Rings */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CircularProgressRing
          label="Total Cistern Reserve"
          valueText={`${data.summary.totalStoredLitres.toLocaleString()} L`}
          subText={`of ${data.summary.totalCapacityLitres.toLocaleString()} L capacity`}
          percent={data.summary.fillPercent}
          color="#00D9FF"
        />
        <CircularProgressRing
          label="Monthly Harvested"
          valueText={`${data.summary.monthlyHarvestedLitres.toLocaleString()} L`}
          subText={`Savings $${data.summary.estimatedMonthlySavingsUsd.toFixed(0)} / mo`}
          percent={84}
          color="#00D69A"
        />
        <CircularProgressRing
          label="Predicted Autonomy"
          valueText={`${data.summary.predictedAvailabilityDays} Days`}
          subText={`Daily use ${data.summary.dailyConsumptionLitres.toLocaleString()} L`}
          percent={Math.min(100, data.summary.predictedAvailabilityDays * 7)}
          color="#75E7FF"
        />
        <CircularProgressRing
          label="IoT Sensor Mesh"
          valueText={`${onlineCount} / ${data.devices.length} Online`}
          subText={data.simulationFlags.stormSimulationMode ? 'Storm Mode Active' : 'Nominal Polling'}
          percent={data.devices.length > 0 ? (onlineCount / data.devices.length) * 100 : 100}
          color="#00D69A"
        />
      </div>

      {/* Weather Strip + Animated Water Tanks */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {data.tanks.map((tank) => {
              const live = liveTanks[tank.id];
              const currentLitres = live ? live.currentLitres : tank.current_level_litres;
              const pumpStatus = live ? live.pumpStatus : tank.pump_status;
              const valveStatus = live ? live.valveStatus : tank.valve_status;

              return (
                <div key={tank.id} className="space-y-2">
                  <LiquidTankGauge
                    name={tank.name}
                    currentLitres={currentLitres}
                    capacityLitres={tank.capacity_litres}
                    minReservePct={tank.min_reserve_pct}
                    overflowThresholdPct={tank.overflow_threshold_pct}
                    pumpStatus={pumpStatus}
                    valveStatus={valveStatus}
                    isDemo={live ? live.isDemo : true}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => handleTogglePump(tank.id, pumpStatus)}
                      disabled={busyTankId === tank.id}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                        pumpStatus === 'running'
                          ? 'border-[#00D69A]/50 bg-[#00D69A]/15 text-[#00D69A]'
                          : 'border-cyan-400/20 bg-[#0D223B] text-slate-300 hover:border-cyan-400/40'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" />
                      {pumpStatus === 'running' ? 'Stop Pump' : 'Start Pump'}
                    </button>
                    <button
                      onClick={() => handleToggleValve(tank.id, valveStatus)}
                      disabled={busyTankId === tank.id}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                        valveStatus === 'open'
                          ? 'border-cyan-400/40 bg-[#123A58]/70 text-cyan-200'
                          : 'border-[#FFAA33]/40 bg-[#FFAA33]/15 text-[#FFAA33]'
                      }`}
                    >
                      <Droplets className="h-3.5 w-3.5" />
                      {valveStatus === 'open' ? 'Divert Bypass' : 'Open Inflow'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Weather Forecast & Quality Summary */}
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-white">Rainfall & Weather Outlook</h3>
              <span className="text-xs text-slate-400">DEMO DATA</span>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-lg border border-cyan-400/15 bg-[#071426] p-4">
              <div className="flex items-center gap-3">
                <CloudRain className="h-8 w-8 text-[#00D9FF]" />
                <div>
                  <div className="text-sm font-semibold text-white">
                    {nextForecast ? `${nextForecast.intensity} Rain Expected (${nextForecast.horizon})` : 'Showers Forecast'}
                  </div>
                  <div className="text-xs text-slate-400">
                    Model: {nextForecast?.model_used || 'LSTM-Hydro'} · Probability {nextForecast?.rain_probability ?? 85}%
                  </div>
                </div>
              </div>
              <div className="text-right font-mono text-xl font-bold tabular-nums text-cyan-300">
                {nextForecast?.rain_mm ?? 12.4} mm
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
              {data.forecasts.slice(0, 3).map((f) => (
                <div key={f.id} className="rounded-lg border border-white/10 bg-[#071426]/80 p-2.5">
                  <div className="font-mono text-xs text-slate-400">{f.horizon}</div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-white">{f.rain_mm} mm</div>
                  <div className="text-[11px] text-cyan-300">{f.rain_probability}% prob</div>
                </div>
              ))}
            </div>
          </div>

          {data.quality && (
            <div className="border-t border-white/10 pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">Filtration Screening (Non-Potable)</span>
                <button
                  onClick={() => onNavigateTab('intelligence', 'iot')}
                  className="text-cyan-300 hover:underline"
                >
                  Full Telemetry
                </button>
              </div>
              <div className="mt-2.5 grid grid-cols-4 gap-2 text-xs">
                <div className="rounded border border-white/10 bg-[#071426] p-2">
                  <div className="text-slate-400">pH</div>
                  <div className="font-mono font-semibold tabular-nums text-white">{data.quality.ph}</div>
                </div>
                <div className="rounded border border-white/10 bg-[#071426] p-2">
                  <div className="text-slate-400">Turbidity</div>
                  <div className="font-mono font-semibold tabular-nums text-white">{data.quality.turbidity_ntu} NTU</div>
                </div>
                <div className="rounded border border-white/10 bg-[#071426] p-2">
                  <div className="text-slate-400">TDS</div>
                  <div className="font-mono font-semibold tabular-nums text-white">{data.quality.tds_ppm} ppm</div>
                </div>
                <div className="rounded border border-white/10 bg-[#071426] p-2">
                  <div className="text-slate-400">Temp</div>
                  <div className="font-mono font-semibold tabular-nums text-white">{data.quality.temperature_c}°C</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Inflow / Outflow Hydrological Chart + AI Recommendations & Alerts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Inflow vs Outflow Flow Balance</h3>
              <p className="text-xs text-slate-400">Litres per minute across last 12 telemetry intervals · DEMO DATA</p>
            </div>
            <button
              onClick={() => onNavigateTab('intelligence', 'analytics')}
              className="text-xs font-medium text-cyan-300 hover:underline"
            >
              Open Analytics
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="inflowGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00D9FF" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#00D9FF" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="outflowGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00D69A" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#00D69A" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="time" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#071426',
                    border: '1px solid rgba(0,217,255,0.25)',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Area type="monotone" dataKey="inflow" name="Inflow (L/min)" stroke="#00D9FF" fill="url(#inflowGrad)" strokeWidth={2} />
                <Area type="monotone" dataKey="outflow" name="Outflow (L/min)" stroke="#00D69A" fill="url(#outflowGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-white">AI Guidance & Recent Alerts</h3>
            <button onClick={() => onNavigateTab('aquaai')} className="text-xs font-medium text-[#00D69A] hover:underline">
              Ask AquaAI
            </button>
          </div>

          <div className="space-y-3">
            {data.recommendations.slice(0, 2).map((rec) => (
              <div key={rec.id} className="rounded-lg border border-cyan-400/15 bg-[#071426]/90 p-3.5">
                <div className="text-xs font-semibold text-[#00D9FF]">{rec.title}</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{rec.description}</p>
              </div>
            ))}

            {data.notifications.slice(0, 2).map((n) => (
              <div key={n.id} className="flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#071426]/70 p-3">
                <AlertTriangle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    n.severity === 'critical'
                      ? 'text-[#FF4D5A]'
                      : n.severity === 'warning'
                        ? 'text-[#FFAA33]'
                        : 'text-[#00D9FF]'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white">{n.title}</div>
                  <div className="mt-0.5 text-xs text-slate-400">{n.message}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
