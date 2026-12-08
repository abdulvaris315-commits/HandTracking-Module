import { useEffect, useRef, useState } from 'react';
import { Camera, Crosshair, Eye, EyeOff, MousePointer2 } from 'lucide-react';
import { SmoothMeshRenderer } from '../engine/handTracker';
import type { ControllerTelemetry } from '../types/controller';
import { PhoneTestField } from './PhoneTestField';
import { SimpleCarTestGame } from './SimpleCarTestGame';

interface TestTabProps {
  cameraState: 'off' | 'starting' | 'active' | 'error';
  onStartCamera: () => void;
  mirror: boolean;
  paused: boolean;
  cursorEnabled: boolean;
  onToggleCursor: () => void;
  onCalibrateCenter: () => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  telemetryRef: React.RefObject<ControllerTelemetry>;
  telemetry: ControllerTelemetry;
}

type TestViewMode = 'split' | 'car' | 'phone';

export function TestTab({
  cameraState,
  onStartCamera,
  mirror,
  paused,
  cursorEnabled,
  onToggleCursor,
  onCalibrateCenter,
  videoRef,
  telemetryRef,
  telemetry,
}: TestTabProps) {
  const [viewMode, setViewMode] = useState<TestViewMode>('split');
  const [showMiniCam, setShowMiniCam] = useState(true);
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const meshRendererRef = useRef<SmoothMeshRenderer | null>(null);

  const cameraActive = cameraState === 'active';

  // Smooth 60Hz mini camera HUD preview so users see hand/face tracking while testing
  useEffect(() => {
    if (!cameraActive || !showMiniCam) return;

    if (!meshRendererRef.current) {
      meshRendererRef.current = new SmoothMeshRenderer();
    }
    const renderer = meshRendererRef.current;

    let rafId = 0;
    let lastTs = performance.now();

    const drawMini = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const canvas = miniCanvasRef.current;
      const video = videoRef.current;
      if (canvas && video && video.readyState >= 2) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          ctx.save();
          if (mirror) {
            ctx.translate(w, 0);
            ctx.scale(-1, 1);
          }
          ctx.drawImage(video, 0, 0, w, h);
          ctx.restore();

          ctx.fillStyle = 'rgba(7, 9, 15, 0.28)';
          ctx.fillRect(0, 0, w, h);

          const tel = telemetryRef.current;
          if (tel) {
            renderer.draw(ctx, w, h, tel, dtSec, false);
          }
        }
      }
      rafId = requestAnimationFrame(drawMini);
    };

    rafId = requestAnimationFrame(drawMini);
    return () => cancelAnimationFrame(rafId);
  }, [cameraActive, mirror, showMiniCam, telemetryRef, videoRef]);

  return (
    <div className="space-y-5">
      {/* Compact Test Arena Toolbar */}
      <div className="glass-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Segmented Layout Switch */}
          <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
            {(
              [
                { id: 'split', label: 'Split View' },
                { id: 'car', label: 'Car Game' },
                { id: 'phone', label: 'Phone Field' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setViewMode(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  viewMode === opt.id
                    ? 'bg-sky-400 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-slate-400">
            <span className={telemetry.stoppedByPalm ? 'text-rose-300 font-semibold' : 'text-sky-300'}>
              {telemetry.stoppedByPalm ? 'STOP · OPEN PALM' : telemetry.activeGestureLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{telemetry.face?.detected ? telemetry.face.expression : 'NO FACE'}</span>
            {cameraActive && (
              <>
                <span aria-hidden="true">·</span>
                <span>{Math.round(telemetry.fps)} FPS</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleCursor}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium whitespace-nowrap transition-colors ${
              cursorEnabled
                ? 'border-sky-400/40 bg-sky-400/15 text-sky-200'
                : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
            }`}
          >
            <MousePointer2 className="h-3.5 w-3.5" />
            <span>{cursorEnabled ? 'Cursor On' : 'Cursor Off'}</span>
          </button>

          {cameraActive ? (
            <>
              <button
                type="button"
                onClick={() => setShowMiniCam((v) => !v)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-300 hover:bg-white/[0.08] whitespace-nowrap"
              >
                {showMiniCam ? <Eye className="h-3.5 w-3.5 text-sky-300" /> : <EyeOff className="h-3.5 w-3.5" />}
                <span>{showMiniCam ? 'Cam HUD On' : 'Cam HUD Off'}</span>
              </button>

              <button
                type="button"
                onClick={onCalibrateCenter}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-300 hover:bg-white/[0.08] whitespace-nowrap"
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>Zero Steer</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onStartCamera}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-400/15 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-400/25 whitespace-nowrap"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Enable Hand Camera</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Test Arena Grid */}
      <div
        className={
          viewMode === 'split'
            ? 'grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]'
            : 'mx-auto max-w-4xl'
        }
      >
        {(viewMode === 'split' || viewMode === 'car') && (
          <div className="space-y-4">
            <SimpleCarTestGame
              telemetryRef={telemetryRef}
              cameraActive={cameraActive}
              paused={paused}
            />

            {/* Optional Compact Mini Camera Preview below Car Game when Camera is Active */}
            {cameraActive && showMiniCam && (
              <div className="glass-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl p-3">
                <div className="relative h-28 w-48 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-black">
                  <canvas
                    ref={miniCanvasRef}
                    width={320}
                    height={180}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-200">
                    Live Hand &amp; Face Tracking HUD
                  </div>
                  <p className="text-xs text-slate-400">
                    Steer the car with hand tilt, pinch to click phone tiles, swipe left/right to cycle phone cards, or open your palm anytime to stop.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-400">
                    <span>Hands: {telemetry.handCount}</span>
                    <span aria-hidden="true">·</span>
                    <span>Keys: {telemetry.activeKeys.length > 0 ? telemetry.activeKeys.join(', ') : 'None'}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {(viewMode === 'split' || viewMode === 'phone') && (
          <div className={viewMode === 'phone' ? 'mx-auto max-w-[400px]' : ''}>
            <PhoneTestField telemetry={telemetry} cameraActive={cameraActive} />
          </div>
        )}
      </div>
    </div>
  );
}
