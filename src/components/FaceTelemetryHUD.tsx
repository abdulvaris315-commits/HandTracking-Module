import type { TrackedFace } from '../types/controller';

interface FaceTelemetryHUDProps {
  face: TrackedFace | null;
  faceEnabled: boolean;
  expressionThreshold: number;
  onResetBlinks: () => void;
}

export function FaceTelemetryHUD({
  face,
  faceEnabled,
  expressionThreshold,
  onResetBlinks,
}: FaceTelemetryHUDProps) {
  const detected = Boolean(faceEnabled && face?.detected);
  const scores = face?.scores;
  const pose = face?.headPose;

  const meters: { label: string; value: number; color: string }[] = [
    { label: 'Smile', value: scores?.smile ?? 0, color: 'bg-emerald-400' },
    { label: 'Jaw Open', value: scores?.jawOpen ?? 0, color: 'bg-sky-400' },
    { label: 'Brow Raise', value: scores?.browRaise ?? 0, color: 'bg-violet-400' },
    { label: 'Brow Furrow', value: scores?.browFurrow ?? 0, color: 'bg-rose-400' },
    { label: 'Blink L', value: scores?.eyeBlinkLeft ?? 0, color: 'bg-amber-400' },
    { label: 'Blink R', value: scores?.eyeBlinkRight ?? 0, color: 'bg-amber-400' },
    { label: 'Cheek Puff', value: scores?.cheekPuff ?? 0, color: 'bg-cyan-400' },
    { label: 'Pucker', value: scores?.mouthPucker ?? 0, color: 'bg-indigo-400' },
  ];

  const gazeDotX = 36 + (scores?.gazeX ?? 0) * 24;
  const gazeDotY = 36 + (scores?.gazeY ?? 0) * 24;
  const thresholdPct = Math.round(expressionThreshold * 100);

  return (
    <section className="glass-surface rounded-2xl p-5">
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
        <h2 className="text-sm font-semibold text-slate-100">
          Face Expressions, Pose & Gaze
        </h2>
        <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-slate-400">
          <span>{!faceEnabled ? 'Disabled' : detected ? '478 pts' : 'No face'}</span>
          <span aria-hidden="true">·</span>
          <span className="text-emerald-300 font-semibold">
            {detected ? face?.expression : 'STANDBY'}
          </span>
        </div>
      </div>

      {/* Head Pose + Eye Gaze Radar + Blink Counter */}
      <div className="mt-4 grid grid-cols-[1fr_84px] gap-4 items-center">
        <div className="space-y-2 font-mono text-xs tabular-nums">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Head Yaw / Pitch / Roll</span>
            <span className="text-slate-100">
              {pose ? `${fmtDeg(pose.yaw)} / ${fmtDeg(pose.pitch)} / ${fmtDeg(pose.roll)}` : '0° / 0° / 0°'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Head Gesture</span>
            <span className="text-amber-300">
              {detected ? face?.headGesture ?? 'NONE' : 'NONE'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Eye Gaze</span>
            <span className="text-sky-300">
              {detected ? face?.gaze ?? 'CENTER' : 'CENTER'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Blinks</span>
            <div className="flex items-center gap-2">
              <span className="text-slate-100">{face?.blinkCount ?? 0}</span>
              <button
                type="button"
                onClick={onResetBlinks}
                className="text-[11px] text-slate-500 hover:text-slate-300 transition-colors"
              >
                Reset
              </button>
            </div>
          </div>
        </div>

        {/* Compact Eye Gaze Radar */}
        <div className="flex flex-col items-center">
          <svg
            viewBox="0 0 72 72"
            className="h-[72px] w-[72px] rounded-xl border border-white/10 bg-slate-950/65"
            aria-label="Eye gaze radar"
          >
            <line x1="36" y1="6" x2="36" y2="66" stroke="rgba(148,163,184,0.18)" />
            <line x1="6" y1="36" x2="66" y2="36" stroke="rgba(148,163,184,0.18)" />
            <circle cx="36" cy="36" r="22" fill="none" stroke="rgba(148,163,184,0.15)" strokeDasharray="3 3" />
            <circle
              cx={gazeDotX}
              cy={gazeDotY}
              r="5"
              fill={detected ? '#38bdf8' : '#475569'}
            />
          </svg>
          <span className="mt-1 font-mono text-[10px] text-slate-500">Gaze</span>
        </div>
      </div>

      {/* 8 Live Blendshape Channels */}
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-white/8 pt-3.5">
        {meters.map((m) => {
          const pct = Math.min(100, Math.round(m.value * 100));
          const active = m.value >= expressionThreshold;
          return (
            <div key={m.label}>
              <div className="mb-1 flex items-center justify-between font-mono text-[11px] tabular-nums">
                <span className={active ? 'text-slate-100 font-semibold' : 'text-slate-400'}>
                  {m.label}
                </span>
                <span className={active ? 'text-emerald-300' : 'text-slate-400'}>
                  {pct}%
                </span>
              </div>
              <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
                <div
                  className={`h-full rounded-full transition-[width] duration-75 ${m.color}`}
                  style={{ width: `${pct}%`, opacity: active ? 1 : 0.6 }}
                />
                {/* Threshold tick indicator */}
                <div
                  aria-hidden="true"
                  className="absolute top-0 bottom-0 w-[1.5px] bg-white/55"
                  style={{ left: `${thresholdPct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function fmtDeg(v: number): string {
  const r = Math.round(v);
  return r >= 0 ? `+${r}°` : `${r}°`;
}
