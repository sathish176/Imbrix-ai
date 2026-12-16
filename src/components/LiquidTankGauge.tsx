import React from 'react';

interface LiquidTankGaugeProps {
  name: string;
  currentLitres: number;
  capacityLitres: number;
  minReservePct: number;
  overflowThresholdPct: number;
  pumpStatus: string;
  valveStatus: string;
  isDemo?: boolean;
}

export const LiquidTankGauge: React.FC<LiquidTankGaugeProps> = ({
  name,
  currentLitres,
  capacityLitres,
  minReservePct,
  overflowThresholdPct,
  pumpStatus,
  valveStatus,
  isDemo = true,
}) => {
  const pct = capacityLitres > 0 ? Math.min(100, Math.max(0, (currentLitres / capacityLitres) * 100)) : 0;
  const isNearOverflow = pct >= overflowThresholdPct;
  const isLow = pct <= minReservePct;

  const fillColor = isNearOverflow
    ? '#FFAA33'
    : isLow
      ? '#FF4D5A'
      : '#00D9FF';

  const waterTopY = 140 - (pct / 100) * 120;

  return (
    <div className="flex flex-col justify-between rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="text-base font-semibold text-white">{name}</h4>
          <p className="mt-0.5 text-xs text-slate-400">
            {isDemo ? 'DEMO DATA' : 'Hardware Live'} · Pump {pumpStatus === 'running' ? 'Active' : 'Standby'} · Valve {valveStatus.replace('_', ' ')}
          </p>
        </div>
        <span className="font-mono text-xl font-semibold tabular-nums text-cyan-300">
          {pct.toFixed(1)}%
        </span>
      </div>

      <div className="my-4 flex items-center gap-5">
        {/* Animated SVG Tank */}
        <div className="relative h-36 w-28 shrink-0 overflow-hidden rounded-lg border border-cyan-300/25 bg-[#071426]">
          <svg viewBox="0 0 100 140" className="h-full w-full" preserveAspectRatio="none">
            <defs>
              <linearGradient id={`tankGrad-${name.replace(/\s+/g, '')}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={fillColor} stopOpacity="0.82" />
                <stop offset="100%" stopColor="#123A58" stopOpacity="0.95" />
              </linearGradient>
              <clipPath id={`tankClip-${name.replace(/\s+/g, '')}`}>
                <rect x="0" y="0" width="100" height="140" rx="6" />
              </clipPath>
            </defs>

            <g clipPath={`url(#tankClip-${name.replace(/\s+/g, '')})`}>
              {/* Liquid body */}
              <g
                style={{
                  transform: `translateY(${waterTopY}px)`,
                  transition: 'transform 0.7s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <path
                  className="animate-wave"
                  d="M 0 6 Q 25 0 50 6 T 100 6 T 150 6 T 200 6 L 200 160 L 0 160 Z"
                  fill={`url(#tankGrad-${name.replace(/\s+/g, '')})`}
                />
              </g>

              {/* Safety Threshold Marker Lines */}
              <line
                x1="0"
                y1={140 - (overflowThresholdPct / 100) * 120}
                x2="100"
                y2={140 - (overflowThresholdPct / 100) * 120}
                stroke="#FFAA33"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <line
                x1="0"
                y1={140 - (minReservePct / 100) * 120}
                x2="100"
                y2={140 - (minReservePct / 100) * 120}
                stroke="#FF4D5A"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            </g>
          </svg>
        </div>

        {/* Numeric Volume Details */}
        <div className="flex-1 space-y-2.5 text-sm">
          <div>
            <div className="text-xs text-slate-400">Stored Volume</div>
            <div className="font-mono text-lg font-semibold tabular-nums text-white">
              {Math.round(currentLitres).toLocaleString()} L
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Total Capacity</div>
            <div className="font-mono text-sm tabular-nums text-slate-300">
              {Math.round(capacityLitres).toLocaleString()} L
            </div>
          </div>
          <div className="pt-1 text-xs">
            <span className="text-slate-400">Safety Envelope: </span>
            <span className="font-mono tabular-nums text-slate-300">
              {minReservePct}% – {overflowThresholdPct}%
            </span>
          </div>
        </div>
      </div>

      {/* Status text (accessible, never hue-only) */}
      <div className="border-t border-white/10 pt-2.5 text-xs">
        {isNearOverflow ? (
          <span className="font-medium text-[#FFAA33]">Overflow Threshold Reached — Bypass Ready</span>
        ) : isLow ? (
          <span className="font-medium text-[#FF4D5A]">Low Reserve Guardrail Active</span>
        ) : (
          <span className="font-medium text-[#00D69A]">Nominal Operating Level</span>
        )}
      </div>
    </div>
  );
};

interface CircularRingProps {
  label: string;
  valueText: string;
  subText: string;
  percent: number;
  color?: string;
}

export const CircularProgressRing: React.FC<CircularRingProps> = ({
  label,
  valueText,
  subText,
  percent,
  color = '#00D9FF',
}) => {
  const clamped = Math.min(100, Math.max(0, percent));
  const r = 34;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex items-center gap-4 rounded-xl border border-cyan-400/15 bg-[#0D223B]/75 p-4">
      <div className="relative h-20 w-20 shrink-0">
        <svg viewBox="0 0 84 84" className="h-full w-full -rotate-90">
          <circle
            cx="42"
            cy="42"
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="7"
          />
          <circle
            cx="42"
            cy="42"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 0.7s cubic-bezier(0.16, 1, 0.3, 1)' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center font-mono text-xs font-semibold tabular-nums text-white">
          {Math.round(clamped)}%
        </div>
      </div>
      <div className="min-w-0">
        <div className="text-xs text-slate-400">{label}</div>
        <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-white">{valueText}</div>
        <div className="mt-0.5 text-xs text-slate-400">{subText}</div>
      </div>
    </div>
  );
};
