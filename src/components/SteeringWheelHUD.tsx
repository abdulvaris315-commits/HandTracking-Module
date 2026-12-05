import type { ControllerTelemetry } from '../types/controller';

interface SteeringWheelHUDProps {
  telemetry: ControllerTelemetry;
  compact?: boolean;
}

export function SteeringWheelHUD({ telemetry, compact = false }: SteeringWheelHUDProps) {
  const angle = telemetry.steeringAngle;
  const throttlePct = Math.round(telemetry.throttle * 100);
  const brakePct = Math.round(telemetry.brake * 100);

  const hand1 = telemetry.hands.find((h) => h.id === 1);
  const hand2 = telemetry.hands.find((h) => h.id === 2);

  return (
    <div className={`glass-surface rounded-2xl ${compact ? 'p-4' : 'p-5'}`}>
      {/* Top Monospace Telemetry Strip (Unboxed, Zero-Pill) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-3">
        <h2 className="text-sm font-semibold text-slate-100">
          Virtual Steering & Pedals
        </h2>
        <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-slate-400">
          <span>{telemetry.mode}-Hand</span>
          <span aria-hidden="true">·</span>
          <span>{telemetry.fps} FPS</span>
          <span aria-hidden="true">·</span>
          <span className="text-slate-200">
            {telemetry.inputSource === 'CAMERA' ? 'Live Camera' : 'Standby'}
          </span>
        </div>
      </div>

      {/* Steering Wheel Visual + Pedal Bars */}
      <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-[164px_1fr] items-center">
        {/* SVG Steering Wheel */}
        <div className="flex flex-col items-center justify-center">
          <div className="relative h-36 w-36">
            <svg viewBox="0 0 160 160" className="h-full w-full overflow-visible" aria-label="Virtual steering wheel">
              {/* Outer degree track */}
              <circle
                cx="80"
                cy="80"
                r="70"
                fill="none"
                stroke="rgba(148,163,184,0.14)"
                strokeWidth="2"
                strokeDasharray="4 6"
              />
              {/* Center top notch reference */}
              <line x1="80" y1="6" x2="80" y2="16" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />

              {/* Rotating Wheel Group */}
              <g
                style={{
                  transform: `rotate(${angle.toFixed(1)}deg)`,
                  transformOrigin: '80px 80px',
                  transition: 'transform 65ms linear',
                }}
              >
                {/* Rim */}
                <circle
                  cx="80"
                  cy="80"
                  r="58"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeOpacity="0.88"
                  strokeWidth="10"
                />
                {/* Top 12-o'clock indicator band */}
                <path
                  d="M 73 22.5 A 58 58 0 0 1 87 22.5"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="10"
                  strokeLinecap="butt"
                />
                {/* Left / Right Grip markers */}
                <path
                  d="M 22.5 68 A 58 58 0 0 0 22.5 92"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="11"
                  strokeOpacity="0.6"
                />
                <path
                  d="M 137.5 68 A 58 58 0 0 1 137.5 92"
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="11"
                  strokeOpacity="0.6"
                />
                {/* Spokes */}
                <line x1="27" y1="80" x2="133" y2="80" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" />
                <line x1="80" y1="80" x2="80" y2="133" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" />
                {/* Hub */}
                <circle cx="80" cy="80" r="18" fill="#0f172a" stroke="#64748b" strokeWidth="2" />
                <circle cx="80" cy="80" r="5" fill={Math.abs(angle) > 6 ? '#38bdf8' : '#94a3b8'} />
              </g>
            </svg>
          </div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-100">
            {angle >= 0 ? `+${angle.toFixed(0)}°` : `${angle.toFixed(0)}°`}
          </div>
          <div className="font-mono text-[11px] text-slate-400">
            Offset {telemetry.calibratedOffset >= 0 ? '+' : ''}
            {telemetry.calibratedOffset.toFixed(0)}°
          </div>
        </div>

        {/* Pedals + Active Triggers */}
        <div className="space-y-3.5">
          {/* Throttle */}
          <div>
            <div className="mb-1 flex items-center justify-between font-mono text-xs tabular-nums">
              <span className="text-slate-300">Throttle</span>
              <span className="text-emerald-300">{throttlePct}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800/90">
              <div
                className="h-full rounded-full bg-emerald-400 transition-[width] duration-75"
                style={{ width: `${throttlePct}%` }}
              />
            </div>
          </div>

          {/* Brake / Drift */}
          <div>
            <div className="mb-1 flex items-center justify-between font-mono text-xs tabular-nums">
              <span className="text-slate-300">Brake / Drift</span>
              <span className="text-rose-300">{brakePct}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800/90">
              <div
                className="h-full rounded-full bg-rose-400 transition-[width] duration-75"
                style={{ width: `${brakePct}%` }}
              />
            </div>
          </div>

          {/* Action State Line */}
          <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-xs">
            <div
              className={`rounded-lg border px-2.5 py-1.5 text-center transition-colors ${
                telemetry.nitro
                  ? 'border-sky-400/60 bg-sky-400/20 text-sky-200'
                  : 'border-white/8 bg-white/[0.03] text-slate-500'
              }`}
            >
              NITRO {telemetry.nitro ? 'ON' : 'OFF'}
            </div>
            <div
              className={`rounded-lg border px-2.5 py-1.5 text-center transition-colors ${
                telemetry.fire
                  ? 'border-amber-400/60 bg-amber-400/20 text-amber-200'
                  : 'border-white/8 bg-white/[0.03] text-slate-500'
              }`}
            >
              FIRE {telemetry.fire ? 'ON' : 'OFF'}
            </div>
            <div
              className={`rounded-lg border px-2.5 py-1.5 text-center transition-colors ${
                telemetry.shield
                  ? 'border-indigo-400/60 bg-indigo-400/20 text-indigo-200'
                  : 'border-white/8 bg-white/[0.03] text-slate-500'
              }`}
            >
              SHIELD {telemetry.shield ? 'ON' : 'OFF'}
            </div>
          </div>

          {/* Per-Hand Telemetry Readout */}
          <div className="border-t border-white/8 pt-3 font-mono text-xs tabular-nums">
            <div className="flex items-center justify-between text-slate-300">
              <span className="text-sky-300">Hand 1</span>
              <span>
                {hand1
                  ? `${hand1.pose} / ${hand1.dynamic} · p:${hand1.pinchDist.toFixed(2)}`
                  : 'Not detected'}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-slate-300">
              <span className="text-amber-300">Hand 2</span>
              <span>
                {hand2
                  ? `${hand2.pose} / ${hand2.dynamic} · p:${hand2.pinchDist.toFixed(2)}`
                  : telemetry.mode === 1
                    ? 'Single-hand mode'
                    : 'Not detected'}
              </span>
            </div>
          </div>

          {/* Active Emitted Keys */}
          <div className="flex items-center justify-between border-t border-white/8 pt-2.5 font-mono text-[11px] text-slate-400">
            <span>Mapped Keys</span>
            <span className="truncate max-w-[230px] text-right text-slate-200">
              {telemetry.activeKeys.length > 0 ? telemetry.activeKeys.join(' + ') : 'None'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
