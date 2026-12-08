import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { ControllerTelemetry } from '../types/controller';

interface SimpleCarTestGameProps {
  telemetryRef: React.RefObject<ControllerTelemetry>;
  cameraActive: boolean;
  paused: boolean;
}

type GameStatus = 'READY' | 'PLAYING' | 'GAME_OVER';

interface TrafficCar {
  id: number;
  lane: number;
  x: number;
  y: number;
  w: number;
  h: number;
  speed: number;
  color: string;
  passed: boolean;
}

interface GateRing {
  x: number;
  y: number;
  radius: number;
  collected: boolean;
}

interface HudSnapshot {
  status: GameStatus;
  speedKmh: number;
  distanceM: number;
  score: number;
  bestScore: number;
  streak: number;
  nitroCharge: number;
  stoppedByPalm: boolean;
  steeringDeg: number;
  throttlePct: number;
  brakePct: number;
}

const LANE_COUNT = 4;
const TRAFFIC_COLORS = ['#fbbf24', '#f43f5e', '#a78bfa', '#34d399', '#fb923c'];
const BEST_SCORE_KEY = 'kinetix_car_test_best_v1';

function loadBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number) {
  try {
    window.localStorage.setItem(BEST_SCORE_KEY, String(Math.floor(score)));
  } catch {
    // ignore storage errors
  }
}

function playBeep(freq: number, durationMs: number, type: OscillatorType = 'sine', gainVal = 0.06) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // audio optional
  }
}

export function SimpleCarTestGame({
  telemetryRef,
  cameraActive,
  paused,
}: SimpleCarTestGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const statusRef = useRef<GameStatus>('READY');
  const bestScoreRef = useRef<number>(loadBestScore());
  const keysRef = useRef<Set<string>>(new Set());

  const [hud, setHud] = useState<HudSnapshot>({
    status: 'READY',
    speedKmh: 0,
    distanceM: 0,
    score: 0,
    bestScore: bestScoreRef.current,
    streak: 0,
    nitroCharge: 100,
    stoppedByPalm: false,
    steeringDeg: 0,
    throttlePct: 0,
    brakePct: 0,
  });

  const gameRef = useRef({
    carX: 0.5, // normalized 0..1 across road width
    carTilt: 0,
    speed: 180, // px/sec road scroll
    distance: 0,
    score: 0,
    streak: 0,
    nitroCharge: 100,
    roadOffset: 0,
    spawnTimer: 0,
    gateTimer: 0,
    nextId: 1,
    traffic: [] as TrafficCar[],
    gates: [] as GateRing[],
    flashAlpha: 0,
  });

  const resetGame = useCallback((startImmediately: boolean) => {
    const g = gameRef.current;
    g.carX = 0.5;
    g.carTilt = 0;
    g.speed = startImmediately ? 240 : 0;
    g.distance = 0;
    g.score = 0;
    g.streak = 0;
    g.nitroCharge = 100;
    g.roadOffset = 0;
    g.spawnTimer = 0.6;
    g.gateTimer = 1.4;
    g.traffic = [];
    g.gates = [];
    g.flashAlpha = 0;
    statusRef.current = startImmediately ? 'PLAYING' : 'READY';

    setHud({
      status: statusRef.current,
      speedKmh: startImmediately ? 72 : 0,
      distanceM: 0,
      score: 0,
      bestScore: bestScoreRef.current,
      streak: 0,
      nitroCharge: 100,
      stoppedByPalm: false,
      steeringDeg: 0,
      throttlePct: 0,
      brakePct: 0,
    });

    if (startImmediately && soundEnabledRef.current) {
      playBeep(520, 90, 'triangle', 0.05);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
        if (statusRef.current === 'PLAYING') {
          e.preventDefault();
        }
      }
      keysRef.current.add(e.code);
      if (e.code === 'Enter' && statusRef.current !== 'PLAYING') {
        resetGame(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [resetGame]);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastHudSync = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(320, Math.round(rect.width));
      const height = Math.max(260, Math.round(rect.height));
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Gather fused input from camera telemetry + keyboard fallback
      const tel = telemetryRef.current;
      const keys = keysRef.current;
      const kbSteer =
        (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) -
        (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
      const kbGas = keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0;
      const kbBrake = keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0;
      const kbNitro = keys.has('Space') || keys.has('ShiftLeft');

      const camActive = cameraActive && !paused && tel.inputSource === 'CAMERA';
      const stoppedByPalm = camActive && tel.stoppedByPalm;

      const steerInput = stoppedByPalm
        ? 0
        : kbSteer !== 0
          ? kbSteer
          : camActive
            ? tel.steeringNormalized
            : 0;

      const gasInput = stoppedByPalm
        ? 0
        : Math.max(kbGas, camActive ? tel.throttle : 0);

      const brakeInput = stoppedByPalm
        ? 1
        : Math.max(kbBrake, camActive ? tel.brake : 0);

      const nitroInput = !stoppedByPalm && (kbNitro || (camActive && tel.nitro));

      const g = gameRef.current;
      const roadW = Math.min(width - 48, 420);
      const roadLeft = (width - roadW) * 0.5;
      const roadRight = roadLeft + roadW;
      const laneW = roadW / LANE_COUNT;
      const carW = Math.min(42, laneW * 0.48);
      const carH = carW * 1.72;
      const carY = height - carH - 28;

      if (statusRef.current === 'PLAYING') {
        const usingNitro = nitroInput && g.nitroCharge > 4;
        if (usingNitro) {
          g.nitroCharge = Math.max(0, g.nitroCharge - dt * 42);
        } else {
          g.nitroCharge = Math.min(100, g.nitroCharge + dt * 14);
        }

        // Speed physics: cruising gently at 210 if hands detected without brake, fast on gas/nitro, instant stop on OPEN_PALM
        const baseCruise = stoppedByPalm ? 0 : 195;
        const targetSpeed = stoppedByPalm
          ? 0
          : usingNitro
            ? 560
            : brakeInput > 0.15
              ? Math.max(70, baseCruise * (1 - brakeInput * 0.72))
              : baseCruise + gasInput * 255;

        const accelRate = stoppedByPalm ? 11 : brakeInput > 0.15 ? 7 : usingNitro ? 6.5 : 4.2;
        g.speed += (targetSpeed - g.speed) * (1 - Math.exp(-dt * accelRate));
        if (g.speed < 2 && stoppedByPalm) g.speed = 0;

        // Smooth lateral steering across road
        const steerSpeed = 0.85 + (g.speed / 560) * 0.35;
        g.carX = Math.max(0.08, Math.min(0.92, g.carX + steerInput * steerSpeed * dt));
        const targetTilt = steerInput * 0.24;
        g.carTilt += (targetTilt - g.carTilt) * (1 - Math.exp(-dt * 14));

        g.roadOffset = (g.roadOffset + g.speed * dt) % 56;
        g.distance += (g.speed * dt) * 0.08;
        g.score += (g.speed * dt) * 0.035;
        g.flashAlpha = Math.max(0, g.flashAlpha - dt * 2.5);

        // Spawn oncoming traffic cars
        g.spawnTimer -= dt;
        if (g.spawnTimer <= 0 && g.speed > 60) {
          const lane = Math.floor(Math.random() * LANE_COUNT);
          const laneCenter = roadLeft + laneW * (lane + 0.5);
          // Prevent overlapping spawns in same lane
          const tooClose = g.traffic.some((t) => t.lane === lane && t.y < 140);
          if (!tooClose) {
            g.traffic.push({
              id: g.nextId++,
              lane,
              x: laneCenter,
              y: -carH - 12,
              w: carW * 0.96,
              h: carH * 0.94,
              speed: 110 + Math.random() * 85,
              color: TRAFFIC_COLORS[g.nextId % TRAFFIC_COLORS.length],
              passed: false,
            });
          }
          g.spawnTimer = Math.max(0.58, 1.35 - g.speed / 720);
        }

        // Spawn bonus checkpoint rings
        g.gateTimer -= dt;
        if (g.gateTimer <= 0 && g.speed > 60) {
          const lane = Math.floor(Math.random() * LANE_COUNT);
          const gx = roadLeft + laneW * (lane + 0.5);
          const blocked = g.traffic.some((t) => Math.abs(t.x - gx) < laneW * 0.6 && t.y < 120);
          if (!blocked) {
            g.gates.push({ x: gx, y: -36, radius: 17, collected: false });
          }
          g.gateTimer = 1.9 + Math.random() * 1.1;
        }

        const playerPxX = roadLeft + g.carX * roadW;

        // Update traffic & check collisions
        for (const t of g.traffic) {
          const relSpeed = Math.max(40, g.speed - t.speed * 0.45);
          t.y += relSpeed * dt;

          if (!t.passed && t.y > carY + carH * 0.5) {
            t.passed = true;
            g.score += 15;
          }

          const hitX = Math.abs(playerPxX - t.x) < (carW + t.w) * 0.42;
          const hitY = Math.abs(carY + carH * 0.5 - (t.y + t.h * 0.5)) < (carH + t.h) * 0.42;
          if (hitX && hitY) {
            statusRef.current = 'GAME_OVER';
            g.flashAlpha = 0.7;
            if (Math.floor(g.score) > bestScoreRef.current) {
              bestScoreRef.current = Math.floor(g.score);
              saveBestScore(bestScoreRef.current);
            }
            if (soundEnabledRef.current) {
              playBeep(150, 220, 'sawtooth', 0.08);
            }
            break;
          }
        }
        g.traffic = g.traffic.filter((t) => t.y < height + 90);

        // Update bonus rings
        for (const gate of g.gates) {
          gate.y += g.speed * dt;
          if (!gate.collected) {
            const dist = Math.hypot(playerPxX - gate.x, carY + carH * 0.45 - gate.y);
            if (dist < gate.radius + carW * 0.52) {
              gate.collected = true;
              g.streak += 1;
              g.score += 40 + g.streak * 10;
              g.nitroCharge = Math.min(100, g.nitroCharge + 22);
              if (soundEnabledRef.current) {
                playBeep(680 + Math.min(260, g.streak * 35), 100, 'sine', 0.06);
              }
            }
          }
        }
        g.gates = g.gates.filter((gate) => !gate.collected && gate.y < height + 50);
      } else {
        // Gentle idle preview tilt when ready so user sees live steering immediately
        const targetTilt = steerInput * 0.24;
        g.carTilt += (targetTilt - g.carTilt) * (1 - Math.exp(-dt * 12));
        if (statusRef.current === 'READY') {
          g.carX = Math.max(0.12, Math.min(0.88, g.carX + steerInput * 0.55 * dt));
        }
      }

      // === RENDER HIGHWAY ===
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, width, height);

      // Shoulder grass/grid strip
      ctx.fillStyle = '#0d1422';
      ctx.fillRect(0, 0, roadLeft, height);
      ctx.fillRect(roadRight, 0, width - roadRight, height);

      // Road surface
      const roadGrad = ctx.createLinearGradient(roadLeft, 0, roadRight, 0);
      roadGrad.addColorStop(0, '#131a29');
      roadGrad.addColorStop(0.5, '#192234');
      roadGrad.addColorStop(1, '#131a29');
      ctx.fillStyle = roadGrad;
      ctx.fillRect(roadLeft, 0, roadW, height);

      // Shoulder rumble strips
      const stripH = 28;
      for (let y = -stripH * 2 + (g.roadOffset % (stripH * 2)); y < height + stripH; y += stripH) {
        const idx = Math.floor((y - g.roadOffset) / stripH);
        const isAccent = idx % 2 === 0;
        ctx.fillStyle = isAccent ? 'rgba(56, 189, 248, 0.45)' : 'rgba(148, 163, 184, 0.16)';
        ctx.fillRect(roadLeft - 6, y, 6, stripH);
        ctx.fillRect(roadRight, y, 6, stripH);
      }

      // Lane dashed lines
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.2)';
      ctx.lineWidth = 2;
      ctx.setLineDash([24, 32]);
      ctx.lineDashOffset = -g.roadOffset;
      for (let i = 1; i < LANE_COUNT; i++) {
        const lx = roadLeft + i * laneW;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx, height);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Nitro slipstream lines
      if (statusRef.current === 'PLAYING' && nitroInput && g.nitroCharge > 4) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 6; i++) {
          const sx = roadLeft + 24 + ((i * 73 + Math.floor(now * 0.2)) % Math.max(40, roadW - 48));
          const sy = ((now * 0.9 + i * 110) % (height + 80)) - 40;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx, sy + 44);
          ctx.stroke();
        }
      }

      // Bonus gate rings
      for (const gate of g.gates) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(gate.x, gate.y, gate.radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#34d399';
        ctx.stroke();
        ctx.fillStyle = '#a7f3d0';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+50', gate.x, gate.y + 0.5);
        ctx.restore();
      }

      // Traffic cars
      for (const t of g.traffic) {
        ctx.save();
        ctx.translate(t.x, t.y + t.h * 0.5);
        // Body
        ctx.fillStyle = t.color;
        ctx.beginPath();
        ctx.roundRect(-t.w * 0.5, -t.h * 0.5, t.w, t.h, 8);
        ctx.fill();
        // Windshield
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.beginPath();
        ctx.roundRect(-t.w * 0.36, -t.h * 0.22, t.w * 0.72, t.h * 0.42, 4);
        ctx.fill();
        // Tail lights
        ctx.fillStyle = '#fecdd3';
        ctx.fillRect(-t.w * 0.4, t.h * 0.38, t.w * 0.24, 4);
        ctx.fillRect(t.w * 0.16, t.h * 0.38, t.w * 0.24, 4);
        ctx.restore();
      }

      // Player car
      const playerPxX = roadLeft + g.carX * roadW;
      ctx.save();
      ctx.translate(playerPxX, carY + carH * 0.5);
      ctx.rotate(g.carTilt);

      // Headlight beams
      const beamGrad = ctx.createLinearGradient(0, -carH * 0.5, 0, -carH * 1.9);
      beamGrad.addColorStop(0, 'rgba(186, 230, 253, 0.28)');
      beamGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(-carW * 0.35, -carH * 0.48);
      ctx.lineTo(-carW * 0.9, -carH * 1.9);
      ctx.lineTo(carW * 0.9, -carH * 1.9);
      ctx.lineTo(carW * 0.35, -carH * 0.48);
      ctx.closePath();
      ctx.fill();

      // Nitro exhaust flame
      if (statusRef.current === 'PLAYING' && nitroInput && g.nitroCharge > 4) {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(-carW * 0.22, carH * 0.48);
        ctx.lineTo(0, carH * 0.85 + Math.random() * 12);
        ctx.lineTo(carW * 0.22, carH * 0.48);
        ctx.closePath();
        ctx.fill();
      }

      // Car shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.beginPath();
      ctx.roundRect(-carW * 0.52 + 3, -carH * 0.48 + 5, carW * 1.04, carH, 10);
      ctx.fill();

      // Main chassis
      ctx.fillStyle = stoppedByPalm ? '#fb7185' : '#38bdf8';
      ctx.beginPath();
      ctx.roundRect(-carW * 0.5, -carH * 0.5, carW, carH, 10);
      ctx.fill();

      // Racing stripe
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(-3, -carH * 0.48, 6, carH * 0.96);

      // Cockpit glass
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(-carW * 0.36, -carH * 0.18, carW * 0.72, carH * 0.44, 5);
      ctx.fill();

      // Brake lights (glow bright rose when braking or OPEN_PALM stopped)
      ctx.fillStyle = brakeInput > 0.15 || stoppedByPalm ? '#ff2a5f' : 'rgba(244, 63, 94, 0.55)';
      ctx.fillRect(-carW * 0.42, carH * 0.4, carW * 0.28, 5);
      ctx.fillRect(carW * 0.14, carH * 0.4, carW * 0.28, 5);

      ctx.restore();

      // Crash flash overlay
      if (g.flashAlpha > 0) {
        ctx.fillStyle = `rgba(244, 63, 94, ${g.flashAlpha * 0.45})`;
        ctx.fillRect(0, 0, width, height);
      }

      // Sync React HUD at ~15fps
      if (now - lastHudSync > 65) {
        lastHudSync = now;
        setHud({
          status: statusRef.current,
          speedKmh: Math.round(g.speed * 0.36),
          distanceM: Math.round(g.distance),
          score: Math.floor(g.score),
          bestScore: bestScoreRef.current,
          streak: g.streak,
          nitroCharge: Math.round(g.nitroCharge),
          stoppedByPalm,
          steeringDeg: Math.round(steerInput * 45),
          throttlePct: Math.round(gasInput * 100),
          brakePct: Math.round(brakeInput * 100),
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [cameraActive, paused, telemetryRef]);

  return (
    <section className="glass-surface overflow-hidden rounded-2xl">
      {/* Compact Game Header & Unboxed Live HUD */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-semibold text-slate-100 whitespace-nowrap">
            Highway Car Test
          </h2>
          <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-slate-400">
            <span className="text-sky-300 font-semibold">{hud.speedKmh} km/h</span>
            <span aria-hidden="true">·</span>
            <span>{hud.distanceM} m</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-100">Score {hud.score}</span>
            <span aria-hidden="true">·</span>
            <span>Best {hud.bestScore}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-slate-300 hover:bg-white/[0.08] whitespace-nowrap"
            title="Toggle sound effects"
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-sky-300" /> : <VolumeX className="h-3.5 w-3.5 text-slate-400" />}
            <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={() => resetGame(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Restart</span>
          </button>
        </div>
      </div>

      {/* Canvas Arena */}
      <div className="relative h-[440px] w-full bg-[#090d16] sm:h-[490px]">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {/* Palm Stop Banner */}
        {hud.stoppedByPalm && hud.status === 'PLAYING' && (
          <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-lg border border-rose-400/40 bg-rose-950/85 px-3 py-1.5 font-mono text-xs font-semibold text-rose-200 backdrop-blur-md">
            OPEN PALM · BRAKE &amp; STOP ACTIVE
          </div>
        )}

        {/* Title / Start Overlay */}
        {hud.status === 'READY' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#07090f]/65 px-6 text-center backdrop-blur-[3px]">
            <h3 className="text-xl font-bold tracking-tight text-slate-50">
              Car Steering &amp; Gesture Test
            </h3>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-300">
              Tilt both hands like a steering wheel (or move 1 hand left/right) to steer, pinch or point for gas, show an open palm to stop, or use W/A/S/D and Arrow keys.
            </p>
            <button
              type="button"
              onClick={() => resetGame(true)}
              className="ios-spring mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-sky-400 px-6 text-sm font-semibold text-slate-950 hover:bg-sky-300 whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Start Test Drive</span>
            </button>
          </div>
        )}

        {/* Game Over Overlay */}
        {hud.status === 'GAME_OVER' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#07090f]/75 px-6 text-center backdrop-blur-sm">
            <p className="font-mono text-xs font-semibold text-rose-300">COLLISION</p>
            <h3 className="mt-1 text-2xl font-bold tracking-tight text-slate-50">
              Run Complete
            </h3>
            <div className="mt-3 flex items-center gap-3 font-mono text-xs tabular-nums text-slate-300">
              <span>Score {hud.score}</span>
              <span aria-hidden="true">·</span>
              <span>{hud.distanceM} m</span>
              <span aria-hidden="true">·</span>
              <span className="text-sky-300">Best {hud.bestScore}</span>
            </div>
            <button
              type="button"
              onClick={() => resetGame(true)}
              className="ios-spring mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-sky-400 px-6 text-sm font-semibold text-slate-950 hover:bg-sky-300 whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Play Again</span>
            </button>
          </div>
        )}
      </div>

      {/* Live Steering / Pedal Telemetry Bar */}
      <div className="grid grid-cols-2 gap-3 border-t border-white/10 px-4 py-3 sm:grid-cols-4">
        <div>
          <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
            <span>Steer</span>
            <span className="tabular-nums text-slate-100">{hud.steeringDeg > 0 ? `+${hud.steeringDeg}°` : `${hud.steeringDeg}°`}</span>
          </div>
          <div className="relative mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="absolute top-0 h-full bg-sky-400 transition-[left,width] duration-75"
              style={{
                left: hud.steeringDeg >= 0 ? '50%' : `${50 + (hud.steeringDeg / 45) * 50}%`,
                width: `${Math.abs(hud.steeringDeg / 45) * 50}%`,
              }}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
            <span>Gas</span>
            <span className="tabular-nums text-emerald-300">{hud.throttlePct}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-emerald-400 transition-[width] duration-75"
              style={{ width: `${hud.throttlePct}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
            <span>Brake</span>
            <span className="tabular-nums text-rose-300">{hud.brakePct}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-rose-400 transition-[width] duration-75"
              style={{ width: `${hud.brakePct}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
            <span>Nitro</span>
            <span className="tabular-nums text-sky-300">{hud.nitroCharge}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-sky-400 transition-[width] duration-75"
              style={{ width: `${hud.nitroCharge}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
