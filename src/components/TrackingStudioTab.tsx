import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Box,
  Camera,
  Circle,
  Crosshair,
  FlipHorizontal2,
  Grid3x3,
  Hand,
  Layers,
  Maximize2,
  Minimize2,
  MousePointer2,
  Pause,
  Play,
  ScanFace,
  Sparkles,
  Square,
} from 'lucide-react';
import { SmoothMeshRenderer } from '../engine/handTracker';
import type {
  BackgroundMode,
  ControllerTelemetry,
  SavedTelemetryClip,
  TelemetrySample,
} from '../types/controller';
import { FaceTelemetryHUD } from './FaceTelemetryHUD';
import { PWAInstallButton } from './PWAInstallButton';
import { SteeringWheelHUD } from './SteeringWheelHUD';

interface TrackingStudioTabProps {
  handMode: 1 | 2;
  onChangeHandMode: (mode: 1 | 2) => void;
  enableHands: boolean;
  onToggleHands: () => void;
  enableFace: boolean;
  onToggleFace: () => void;
  enablePose: boolean;
  onTogglePose: () => void;
  enableObjects: boolean;
  onToggleObjects: () => void;
  backgroundMode: BackgroundMode;
  onCycleBackgroundMode: () => void;
  getMaskCanvas: () => HTMLCanvasElement | null;
  cursorEnabled: boolean;
  onToggleCursor: () => void;
  mirror: boolean;
  onToggleMirror: () => void;
  paused: boolean;
  onTogglePause: () => void;
  onCalibrateCenter: () => void;
  onResetBlinks: () => void;
  expressionThreshold: number;
  activePresetName: string;
  cameraState: 'off' | 'starting' | 'active' | 'error';
  cameraError: string | null;
  onStartCamera: () => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  telemetryRef: React.RefObject<ControllerTelemetry>;
  telemetry: ControllerTelemetry;
  onSaveClip: (clip: SavedTelemetryClip) => void;
}

interface TrailPoint {
  x: number;
  y: number;
  t: number;
}

interface GestureEventItem {
  id: number;
  time: string;
  label: string;
  steerDeg: number;
}

export function TrackingStudioTab({
  handMode,
  onChangeHandMode,
  enableHands,
  onToggleHands,
  enableFace,
  onToggleFace,
  enablePose,
  onTogglePose,
  enableObjects,
  onToggleObjects,
  backgroundMode,
  onCycleBackgroundMode,
  getMaskCanvas,
  cursorEnabled,
  onToggleCursor,
  mirror,
  onToggleMirror,
  paused,
  onTogglePause,
  onCalibrateCenter,
  onResetBlinks,
  expressionThreshold,
  activePresetName,
  cameraState,
  cameraError,
  onStartCamera,
  videoRef,
  telemetryRef,
  telemetry,
  onSaveClip,
}: TrackingStudioTabProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fgBufferRef = useRef<HTMLCanvasElement | null>(null);
  const smoothMeshRef = useRef<SmoothMeshRenderer>(new SmoothMeshRenderer());

  const [showTrails, setShowTrails] = useState(true);
  const [showFaceMesh, setShowFaceMesh] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [eventLog, setEventLog] = useState<GestureEventItem[]>([]);

  const trailsRef = useRef<[TrailPoint[], TrailPoint[]]>([[], []]);
  const lastLoggedGestureRef = useRef('');
  const eventSeqRef = useRef(0);

  const recRef = useRef<{
    active: boolean;
    startedAt: number;
    lastSampleAt: number;
    steerSum: number;
    steerCount: number;
    peakSteer: number;
    startBlinks: number;
    gestureCounts: Record<string, number>;
    lastGesture: string;
    samples: TelemetrySample[];
  }>({
    active: false,
    startedAt: 0,
    lastSampleAt: 0,
    steerSum: 0,
    steerCount: 0,
    peakSteer: 0,
    startBlinks: 0,
    gestureCounts: {},
    lastGesture: '',
    samples: [],
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.code === 'KeyC') onCalibrateCenter();
      if (e.code === 'KeyP') onTogglePause();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCalibrateCenter, onTogglePause]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    if (cameraState !== 'active') {
      smoothMeshRef.current.reset();
    }
  }, [cameraState]);

  useEffect(() => {
    const label = telemetry.activeGestureLabel;
    if (
      cameraState === 'active' &&
      !paused &&
      label !== 'IDLE' &&
      label !== 'NEUTRAL' &&
      label !== lastLoggedGestureRef.current
    ) {
      lastLoggedGestureRef.current = label;
      const now = new Date();
      const timeStr = now.toTimeString().slice(0, 8);
      eventSeqRef.current += 1;
      const entry: GestureEventItem = {
        id: eventSeqRef.current,
        time: timeStr,
        label,
        steerDeg: Math.round(telemetry.steeringAngle),
      };
      setEventLog((prev) => [entry, ...prev].slice(0, 6));
    } else if (label === 'IDLE' || label === 'NEUTRAL') {
      lastLoggedGestureRef.current = '';
    }
  }, [cameraState, paused, telemetry.activeGestureLabel, telemetry.steeringAngle]);

  // Butter-smooth 60-120fps interpolated render loop for hands + 478-pt face mesh
  useEffect(() => {
    let rafId = 0;
    let lastRenderTs = performance.now();

    const renderFrame = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.001, (now - lastRenderTs) / 1000));
      lastRenderTs = now;

      const target = canvasRef.current;
      const video = videoRef.current;
      const tel = telemetryRef.current;

      if (target) {
        const ctx = target.getContext('2d');
        if (ctx) {
          const w = target.width;
          const h = target.height;
          ctx.clearRect(0, 0, w, h);

          if (cameraState === 'active' && video && video.readyState >= 2) {
            const maskCanvas = backgroundMode !== 'none' ? getMaskCanvas() : null;
            if (backgroundMode !== 'none' && maskCanvas) {
              // 1. Draw Studio Background (Blur or Obsidian Grid)
              if (backgroundMode === 'blur') {
                ctx.save();
                ctx.filter = 'blur(16px) brightness(0.68)';
                if (mirror) {
                  ctx.translate(w, 0);
                  ctx.scale(-1, 1);
                }
                ctx.drawImage(video, -16, -16, w + 32, h + 32);
                ctx.restore();
              } else {
                const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.4, 20, w * 0.5, h * 0.5, w * 0.72);
                bgGrad.addColorStop(0, '#121b2d');
                bgGrad.addColorStop(1, '#06080e');
                ctx.fillStyle = bgGrad;
                ctx.fillRect(0, 0, w, h);
                ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
                ctx.lineWidth = 1;
                for (let x = 48; x < w; x += 48) {
                  ctx.beginPath();
                  ctx.moveTo(x, 0);
                  ctx.lineTo(x, h);
                  ctx.stroke();
                }
                for (let y = 48; y < h; y += 48) {
                  ctx.beginPath();
                  ctx.moveTo(0, y);
                  ctx.lineTo(w, y);
                  ctx.stroke();
                }
              }

              // 2. Composite crisp foreground person cutout via MediaPipe Selfie Segmenter alpha mask
              if (!fgBufferRef.current) {
                fgBufferRef.current = document.createElement('canvas');
              }
              const fg = fgBufferRef.current;
              if (fg.width !== w || fg.height !== h) {
                fg.width = w;
                fg.height = h;
              }
              const fctx = fg.getContext('2d');
              if (fctx) {
                fctx.clearRect(0, 0, w, h);
                fctx.save();
                fctx.globalCompositeOperation = 'source-over';
                if (mirror) {
                  fctx.translate(w, 0);
                  fctx.scale(-1, 1);
                }
                fctx.drawImage(video, 0, 0, w, h);
                fctx.globalCompositeOperation = 'destination-in';
                fctx.drawImage(maskCanvas, 0, 0, w, h);
                fctx.restore();
                ctx.drawImage(fg, 0, 0, w, h);
              }
            } else {
              ctx.save();
              if (mirror) {
                ctx.translate(w, 0);
                ctx.scale(-1, 1);
              }
              ctx.drawImage(video, 0, 0, w, h);
              ctx.restore();
            }

            const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.25, w * 0.5, h * 0.5, w * 0.72);
            vig.addColorStop(0, 'rgba(7, 9, 15, 0)');
            vig.addColorStop(1, 'rgba(7, 9, 15, 0.32)');
            ctx.fillStyle = vig;
            ctx.fillRect(0, 0, w, h);
          } else {
            ctx.fillStyle = '#090d16';
            ctx.fillRect(0, 0, w, h);
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
            ctx.lineWidth = 1;
            for (let x = 64; x < w; x += 64) {
              ctx.beginPath();
              ctx.moveTo(x, 0);
              ctx.lineTo(x, h);
              ctx.stroke();
            }
            for (let y = 64; y < h; y += 64) {
              ctx.beginPath();
              ctx.moveTo(0, y);
              ctx.lineTo(w, y);
              ctx.stroke();
            }
          }

          if (cameraState === 'active' && tel) {
            const [t1, t2] = trailsRef.current;
            const h1 = tel.hands.find((x) => x.id === 1);
            const h2 = tel.hands.find((x) => x.id === 2);

            if (!paused && !tel.stoppedByPalm) {
              if (h1) t1.push({ x: h1.indexTip.x * w, y: h1.indexTip.y * h, t: now });
              if (h2) t2.push({ x: h2.indexTip.x * w, y: h2.indexTip.y * h, t: now });
            }
            while (t1.length > 0 && now - t1[0].t > 220) t1.shift();
            while (t2.length > 0 && now - t2[0].t > 220) t2.shift();

            if (showTrails && enableHands) {
              const drawTrail = (pts: TrailPoint[], color: string) => {
                if (pts.length < 2) return;
                ctx.save();
                ctx.lineCap = 'round';
                for (let i = 1; i < pts.length; i++) {
                  const ratio = i / pts.length;
                  ctx.strokeStyle = color;
                  ctx.globalAlpha = ratio * 0.72;
                  ctx.lineWidth = 1.5 + ratio * 4.5;
                  ctx.beginPath();
                  ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
                  ctx.lineTo(pts[i].x, pts[i].y);
                  ctx.stroke();
                }
                ctx.restore();
              };
              drawTrail(t1, '#38bdf8');
              drawTrail(t2, '#fbbf24');
            }

            // Render 60Hz-interpolated hand skeletons + 478-pt face mesh directly onto canvas
            smoothMeshRef.current.draw(ctx, w, h, tel, dtSec, showFaceMesh);

            const rec = recRef.current;
            if (rec.active && !paused) {
              const absSteer = Math.abs(tel.steeringAngle);
              rec.steerSum += absSteer;
              rec.steerCount += 1;
              rec.peakSteer = Math.max(rec.peakSteer, absSteer);

              const g = tel.activeGestureLabel;
              if (g && g !== 'IDLE' && g !== 'NEUTRAL' && g !== rec.lastGesture) {
                rec.gestureCounts[g] = (rec.gestureCounts[g] ?? 0) + 1;
                rec.lastGesture = g;
              } else if (g === 'IDLE' || g === 'NEUTRAL') {
                rec.lastGesture = '';
              }

              if (now - rec.lastSampleAt >= 250) {
                rec.lastSampleAt = now;
                const elapsed = (now - rec.startedAt) / 1000;
                setRecordSeconds(Number(elapsed.toFixed(1)));
                rec.samples.push({
                  t: Number(elapsed.toFixed(2)),
                  steer: Number(tel.steeringAngle.toFixed(1)),
                  throttle: Number(tel.throttle.toFixed(2)),
                  brake: Number(tel.brake.toFixed(2)),
                  gesture: g || 'NONE',
                  expression: tel.face?.expression ?? 'NONE',
                  headYaw: tel.face ? Number(tel.face.headPose.yaw.toFixed(1)) : 0,
                });
                if (rec.samples.length > 120) rec.samples.shift();
              }
            }
          }
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [backgroundMode, cameraState, enableHands, getMaskCanvas, mirror, paused, showFaceMesh, showTrails, telemetryRef, videoRef]);

  const handleToggleRecording = () => {
    const rec = recRef.current;
    if (!rec.active) {
      rec.active = true;
      rec.startedAt = performance.now();
      rec.lastSampleAt = 0;
      rec.steerSum = 0;
      rec.steerCount = 0;
      rec.peakSteer = 0;
      rec.startBlinks = telemetryRef.current?.face?.blinkCount ?? 0;
      rec.gestureCounts = {};
      rec.lastGesture = '';
      rec.samples = [];
      setRecordSeconds(0);
      setRecording(true);
    } else {
      rec.active = false;
      setRecording(false);
      const durationSec = Math.max(0.2, Number(((performance.now() - rec.startedAt) / 1000).toFixed(1)));
      const endBlinks = telemetryRef.current?.face?.blinkCount ?? rec.startBlinks;
      const clip: SavedTelemetryClip = {
        id: `clip-${Date.now()}`,
        timestamp: new Date().toISOString(),
        label: `${activePresetName} (${durationSec}s)`,
        durationSec,
        handMode,
        avgSteeringDeg: rec.steerCount > 0 ? Number((rec.steerSum / rec.steerCount).toFixed(1)) : 0,
        peakSteeringDeg: Number(rec.peakSteer.toFixed(1)),
        blinkCount: Math.max(0, endBlinks - rec.startBlinks),
        gestureCounts: { ...rec.gestureCounts },
        telemetrySamples: [...rec.samples],
      };
      onSaveClip(clip);
      setSaveNotice(`Saved clip (${durationSec}s · ${clip.telemetrySamples.length} samples)`);
      window.setTimeout(() => setSaveNotice(null), 2600);
    }
  };

  const handleToggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted in sandboxed iframes
    }
  };

  const hand1 = telemetry.hands.find((h) => h.id === 1);
  const hand2 = telemetry.hands.find((h) => h.id === 2);

  return (
    <div className="space-y-5">
      {cameraError && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          {cameraError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_420px] items-start">
        {/* Left Dominant Column: Vision Viewport + Finger & Event Kinematics */}
        <div className="space-y-5">
          <div
            ref={stageRef}
            className={`glass-surface overflow-hidden rounded-2xl flex flex-col ${
              isFullscreen ? 'bg-[#07090f] p-4 justify-between h-screen' : ''
            }`}
          >
            {/* Viewport Control Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 px-4 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-sm font-semibold text-slate-100 whitespace-nowrap">
                  Vision Controller
                </h1>
                <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-slate-400">
                  <span className="text-slate-200">{activePresetName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{telemetry.fps} FPS</span>
                  <span aria-hidden="true">·</span>
                  <span>{telemetry.handCount}/{handMode}H</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleCursor}
                  title="Enable live smooth hand cursor across this app"
                  className={`ios-spring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    cursorEnabled
                      ? 'border-sky-400/50 bg-sky-400/20 text-sky-200'
                      : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1]'
                  }`}
                >
                  <MousePointer2 className="h-3.5 w-3.5" />
                  <span>Smooth Cursor</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleHands}
                  className={`ios-spring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    enableHands
                      ? 'border-sky-400/35 bg-sky-400/15 text-sky-200'
                      : 'border-white/10 bg-white/[0.04] text-slate-400 hover:bg-white/[0.08]'
                  }`}
                >
                  <Hand className="h-3.5 w-3.5" />
                  <span>Hands</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleFace}
                  className={`ios-spring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    enableFace
                      ? 'border-emerald-400/35 bg-emerald-400/15 text-emerald-200'
                      : 'border-white/10 bg-white/[0.04] text-slate-400 hover:bg-white/[0.08]'
                  }`}
                >
                  <ScanFace className="h-3.5 w-3.5" />
                  <span>Face</span>
                </button>

                <button
                  type="button"
                  onClick={onTogglePose}
                  title="BlazePose 33-point full-body skeleton & shoulder tilt steering"
                  className={`ios-spring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    enablePose
                      ? 'border-violet-400/40 bg-violet-400/15 text-violet-200'
                      : 'border-white/10 bg-white/[0.04] text-slate-400 hover:bg-white/[0.08]'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" />
                  <span>Pose</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleObjects}
                  title="EfficientDet-Lite0 real-time object detection"
                  className={`ios-spring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    enableObjects
                      ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                      : 'border-white/10 bg-white/[0.04] text-slate-400 hover:bg-white/[0.08]'
                  }`}
                >
                  <Box className="h-3.5 w-3.5" />
                  <span>Objects</span>
                </button>

                <button
                  type="button"
                  onClick={onCycleBackgroundMode}
                  title="MediaPipe Selfie Segmentation background effect"
                  className={`ios-spring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    backgroundMode !== 'none'
                      ? 'border-sky-400/40 bg-sky-400/15 text-sky-200'
                      : 'border-white/10 bg-white/[0.04] text-slate-400 hover:bg-white/[0.08]'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>
                    {backgroundMode === 'none'
                      ? 'BG: Off'
                      : backgroundMode === 'blur'
                        ? 'BG: Blur'
                        : 'BG: Studio'}
                  </span>
                </button>

                <div className="flex items-center rounded-lg border border-white/10 bg-white/[0.04] p-0.5">
                  <button
                    type="button"
                    onClick={() => onChangeHandMode(1)}
                    className={`ios-spring rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                      handMode === 1 ? 'bg-slate-100 text-slate-950' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    1H
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeHandMode(2)}
                    className={`ios-spring rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                      handMode === 2 ? 'bg-slate-100 text-slate-950' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    2H
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowFaceMesh((v) => !v)}
                  title="Toggle 478-point face mesh tessellation"
                  className={`ios-spring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    showFaceMesh
                      ? 'border-violet-400/40 bg-violet-400/15 text-violet-200'
                      : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1]'
                  }`}
                >
                  <Grid3x3 className="h-3.5 w-3.5" />
                  <span>Mesh</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowTrails((v) => !v)}
                  className={`ios-spring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    showTrails
                      ? 'border-sky-400/35 bg-sky-400/15 text-sky-200'
                      : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1]'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Trails</span>
                </button>

                <button
                  type="button"
                  onClick={onCalibrateCenter}
                  title="Calibrate center angle to 0° (C)"
                  className="ios-spring inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-slate-200 hover:bg-white/[0.1] whitespace-nowrap shrink-0"
                >
                  <Crosshair className="h-3.5 w-3.5 text-sky-400" />
                  <span>Calibrate</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleMirror}
                  className={`ios-spring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    mirror
                      ? 'border-sky-400/35 bg-sky-400/15 text-sky-200'
                      : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1]'
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  <span>Mirror</span>
                </button>

                <button
                  type="button"
                  onClick={onTogglePause}
                  disabled={cameraState !== 'active'}
                  title="Pause / Resume tracking (P)"
                  className="ios-spring inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-slate-200 hover:bg-white/[0.1] disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={handleToggleRecording}
                  disabled={cameraState !== 'active'}
                  className={`ios-spring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-40 ${
                    recording
                      ? 'border-rose-400/45 bg-rose-500/20 text-rose-200'
                      : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1]'
                  }`}
                >
                  {recording ? <Square className="h-3 w-3 fill-current" /> : <Circle className="h-3 w-3 text-rose-400 fill-rose-400" />}
                  <span>{recording ? `${recordSeconds.toFixed(1)}s` : 'Record'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  className="ios-spring inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1] shrink-0"
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            {/* Primary Canvas */}
            <div className="relative aspect-[16/9.5] w-full bg-[#090d16]">
              <canvas
                ref={canvasRef}
                width={960}
                height={570}
                className="block h-full w-full"
              />

              {/* Compact HUD readout overlay */}
              {cameraState === 'active' && (
                <div className="pointer-events-none absolute left-3.5 top-3.5 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-slate-950/75 px-3 py-2 backdrop-blur-md font-mono text-xs tabular-nums">
                  {telemetry.stoppedByPalm ? (
                    <strong className="text-rose-300">STOP · OPEN PALM ACTIVE</strong>
                  ) : (
                    <>
                      <span>
                        <span className="text-slate-400">STEER </span>
                        <strong className="text-sky-300">
                          {telemetry.steeringAngle >= 0 ? '+' : ''}
                          {telemetry.steeringAngle.toFixed(1)}°
                        </strong>
                      </span>
                      <span aria-hidden="true" className="text-slate-600">|</span>
                      <span>
                        <span className="text-slate-400">ACTIVE </span>
                        <strong className="text-slate-100">{telemetry.activeGestureLabel}</strong>
                      </span>
                    </>
                  )}
                  {paused && (
                    <>
                      <span aria-hidden="true" className="text-slate-600">|</span>
                      <strong className="text-amber-300">PAUSED</strong>
                    </>
                  )}
                </div>
              )}

              {/* Idle Camera Prompt */}
              {cameraState !== 'active' && (
                <div className="absolute inset-0 flex items-center justify-center p-6">
                  <div className="glass-surface max-w-md w-full rounded-2xl p-6 text-center">
                    <h2 className="text-lg font-bold text-slate-50">
                      MediaPipe Tasks 1.3.0 Vision Studio
                    </h2>
                    <p className="mt-2 text-xs leading-relaxed text-slate-300">
                      Simultaneous neural GestureRecognizer, 478-point Face Landmarker, 33-point BlazePose body tracking, EfficientDet object detection, and live Selfie Segmentation — all on-device.
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={onStartCamera}
                        disabled={cameraState === 'starting'}
                        className="ios-spring inline-flex h-10 items-center gap-2 rounded-xl bg-sky-400 px-5 text-sm font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-60"
                      >
                        <Camera className="h-4 w-4" />
                        <span>{cameraState === 'starting' ? 'Loading Vision Models...' : 'Start Camera'}</span>
                      </button>
                      <PWAInstallButton variant="compact" />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Telemetry Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 px-4 py-2.5 font-mono text-xs text-slate-400">
              <span>
                Outputs:{' '}
                <strong className={telemetry.stoppedByPalm ? 'text-rose-300' : 'text-slate-100'}>
                  {telemetry.stoppedByPalm
                    ? 'STOPPED (OPEN PALM)'
                    : telemetry.activeKeys.length > 0
                      ? telemetry.activeKeys.join(' + ')
                      : 'None'}
                </strong>
              </span>
              <span className="text-emerald-300">
                {saveNotice ?? 'Open Palm = STOP · C: Calibrate · P: Pause'}
              </span>
            </div>
          </div>

          {/* Hand Finger States + Rolling Event Log Row */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <section className="glass-surface rounded-2xl p-5">
              <div className="flex items-center justify-between border-b border-white/8 pb-3">
                <h2 className="text-sm font-semibold text-slate-100">
                  Finger States & Kinematics
                </h2>
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  {enableHands ? 'One-Euro 60Hz' : 'Hands Off'}
                </span>
              </div>

              <div className="mt-3.5 space-y-3.5 font-mono text-xs tabular-nums">
                {[
                  { id: 1, hand: hand1, accent: 'text-sky-300', activeBg: 'bg-sky-400/20 border-sky-400/50 text-sky-200' },
                  { id: 2, hand: hand2, accent: 'text-amber-300', activeBg: 'bg-amber-400/20 border-amber-400/50 text-amber-200' },
                ].map(({ id, hand, accent, activeBg }) => (
                  <div key={id} className={id === 2 ? 'border-t border-white/8 pt-3' : ''}>
                    <div className="flex items-center justify-between">
                      <span className={`font-semibold ${accent}`}>
                        Hand {id} {hand ? `· ${hand.handedness}` : ''}
                      </span>
                      <span className="text-slate-300">
                        {hand ? `${hand.pose} / ${hand.dynamic}` : id === 2 && handMode === 1 ? '1-Hand Mode' : 'Not detected'}
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-5 gap-1.5 text-center text-[11px]">
                      {(
                        [
                          ['THM', hand?.fingers.thumb],
                          ['IDX', hand?.fingers.index],
                          ['MID', hand?.fingers.middle],
                          ['RNG', hand?.fingers.ring],
                          ['PNK', hand?.fingers.pinky],
                        ] as const
                      ).map(([label, extended]) => (
                        <div
                          key={label}
                          className={`rounded-lg border py-1 transition-colors ${
                            extended
                              ? activeBg
                              : 'border-white/8 bg-white/[0.02] text-slate-500'
                          }`}
                        >
                          {label}
                        </div>
                      ))}
                    </div>

                    {hand && (
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                        <span>
                          vel {hand.velocity.dx >= 0 ? '+' : ''}{hand.velocity.dx.toFixed(1)}, {hand.velocity.dy >= 0 ? '+' : ''}{hand.velocity.dy.toFixed(1)}
                        </span>
                        <span>pinch {hand.pinchDist.toFixed(2)}</span>
                        <span>roll {hand.rollAngle >= 0 ? '+' : ''}{hand.rollAngle.toFixed(0)}°</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Rolling Multimodal Event Feed */}
            <section className="glass-surface rounded-2xl p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-white/8 pb-3">
                  <h2 className="text-sm font-semibold text-slate-100">
                    Live Action & Expression Log
                  </h2>
                  {eventLog.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setEventLog([])}
                      className="font-mono text-[11px] text-slate-400 hover:text-slate-200"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {eventLog.length === 0 ? (
                  <div className="py-8 text-center font-mono text-xs text-slate-500">
                    Show Open Palm to STOP, pinch to click, or trigger face expressions.
                  </div>
                ) : (
                  <div className="mt-3 space-y-2 font-mono text-xs tabular-nums">
                    {eventLog.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between border-b border-white/5 pb-1.5 last:border-0"
                      >
                        <span className="text-slate-500">{ev.time}</span>
                        <span className="truncate px-2 text-slate-100">{ev.label}</span>
                        <span className="text-sky-300">
                          {ev.steerDeg >= 0 ? '+' : ''}
                          {ev.steerDeg}°
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-3 border-t border-white/8 pt-2.5 font-mono text-[11px] text-slate-400">
                Cursor:{' '}
                <span className="text-sky-300">
                  {cursorEnabled ? `${Math.round(telemetry.cursor.x * 100)}%, ${Math.round(telemetry.cursor.y * 100)}%` : 'Off'}
                </span>
              </div>
            </section>
          </div>

          {/* MediaPipe Tasks Pipeline: Neural Gestures · BlazePose · Objects · Latency Profiler */}
          <section className="glass-surface rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
              <h2 className="text-sm font-semibold text-slate-100">
                MediaPipe Tasks Pipeline &amp; Benchmarks
              </h2>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums text-slate-400">
                <span>Runtime: <strong className="text-sky-300">{telemetry.benchmarks.delegate}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Total: <strong className="text-slate-100">{telemetry.benchmarks.totalMs.toFixed(1)} ms</strong></span>
                <span aria-hidden="true">·</span>
                <span>H {telemetry.benchmarks.handsMs}ms</span>
                <span aria-hidden="true">·</span>
                <span>F {telemetry.benchmarks.faceMs}ms</span>
                {enablePose && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>P {telemetry.benchmarks.poseMs}ms</span>
                  </>
                )}
                {enableObjects && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Obj {telemetry.benchmarks.objectsMs}ms</span>
                  </>
                )}
                {backgroundMode !== 'none' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Seg {telemetry.benchmarks.segmentMs}ms</span>
                  </>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3 font-mono text-xs tabular-nums">
              {/* Neural GestureRecognizer Readout */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-400">Neural GestureRecognizer</div>
                {[hand1, hand2].map((h, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs">
                    <span className={idx === 0 ? 'text-sky-300' : 'text-amber-300'}>H{idx + 1}</span>
                    <span className="truncate px-2 text-slate-200">
                      {h && h.neuralGesture !== 'None' ? h.neuralGesture : h ? h.pose : '—'}
                    </span>
                    <span className="text-slate-400">
                      {h && h.neuralConfidence > 0 ? `${Math.round(h.neuralConfidence * 100)}%` : '0%'}
                    </span>
                  </div>
                ))}
              </div>

              {/* BlazePose 33-Point Body Telemetry */}
              <div className="space-y-1.5 border-t border-white/8 pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>BlazePose (33 pts)</span>
                  <span className={enablePose ? 'text-violet-300' : 'text-slate-500'}>
                    {enablePose ? (telemetry.pose?.detected ? 'TRACKING' : 'SEARCHING') : 'OFF'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Shoulder Tilt</span>
                  <span className="text-slate-100">
                    {telemetry.pose?.detected
                      ? `${telemetry.pose.shoulderTiltDeg >= 0 ? '+' : ''}${telemetry.pose.shoulderTiltDeg.toFixed(1)}°`
                      : '0.0°'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Lean / Stance</span>
                  <span className="text-violet-200">
                    {telemetry.pose?.detected ? `${telemetry.pose.lean} · ${telemetry.pose.stance}` : '—'}
                  </span>
                </div>
              </div>

              {/* EfficientDet Object Detection */}
              <div className="space-y-1.5 border-t border-white/8 pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>EfficientDet Objects</span>
                  <span className={enableObjects ? 'text-amber-300' : 'text-slate-500'}>
                    {enableObjects ? `${telemetry.objects.length} found` : 'OFF'}
                  </span>
                </div>
                {telemetry.objects.length === 0 ? (
                  <div className="text-[11px] text-slate-500">
                    {enableObjects ? 'Hold any object in frame...' : 'Toggle Objects in toolbar'}
                  </div>
                ) : (
                  <div className="space-y-1">
                    {telemetry.objects.slice(0, 2).map((obj, idx) => (
                      <div key={`${obj.label}-${idx}`} className="flex items-center justify-between text-xs">
                        <span className="truncate text-amber-200">{obj.label}</span>
                        <span className="text-slate-400">{Math.round(obj.score * 100)}%</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Right Column: Face Expression HUD + Virtual Steering Wheel HUD */}
        <div className="space-y-5">
          <FaceTelemetryHUD
            face={telemetry.face}
            faceEnabled={enableFace}
            expressionThreshold={expressionThreshold}
            onResetBlinks={onResetBlinks}
          />
          <SteeringWheelHUD telemetry={telemetry} compact />
        </div>
      </div>
    </div>
  );
}
