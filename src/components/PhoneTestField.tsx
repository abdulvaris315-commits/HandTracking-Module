import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bluetooth,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Flashlight,
  Heart,
  Home,
  Minus,
  Moon,
  Music2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  SkipBack,
  SkipForward,
  Wifi,
} from 'lucide-react';
import type { ControllerTelemetry } from '../types/controller';

interface PhoneTestFieldProps {
  telemetry: ControllerTelemetry;
  cameraActive: boolean;
}

type PhoneScreen = 'home' | 'media' | 'target';

const DEMO_CARDS = [
  {
    title: 'Weather · Tokyo',
    detail: '21° Clear · Light Breeze',
    metric: 'Humidity 48%',
  },
  {
    title: 'Route · Highway 1',
    detail: '14 min · Smooth Traffic',
    metric: '8.4 km remaining',
  },
  {
    title: 'Messages · 2 Unread',
    detail: 'Ready for gesture test',
    metric: 'Just now',
  },
];

const DEMO_TRACKS = [
  { title: 'Midnight Drive', artist: 'Kinetix Audio', length: '3:18' },
  { title: 'Glass Horizon', artist: 'Analog Pulse', length: '2:54' },
  { title: 'Zero Latency', artist: 'Motion Lab', length: '4:02' },
];

export function PhoneTestField({ telemetry, cameraActive }: PhoneTestFieldProps) {
  const [screen, setScreen] = useState<PhoneScreen>('home');
  const [wifiOn, setWifiOn] = useState(true);
  const [btOn, setBtOn] = useState(true);
  const [flashlightOn, setFlashlightOn] = useState(false);
  const [dndOn, setDndOn] = useState(false);
  const [volume, setVolume] = useState(65);
  const [cardIdx, setCardIdx] = useState(0);
  const [noteInput, setNoteInput] = useState('');
  const [sentMessages, setSentMessages] = useState<string[]>(['Hand cursor ready']);

  // Media screen state
  const [isPlaying, setIsPlaying] = useState(true);
  const [trackIdx, setTrackIdx] = useState(0);
  const [likedTracks, setLikedTracks] = useState<Record<number, boolean>>({});

  // Target tap precision screen state
  const [targetPos, setTargetPos] = useState({ x: 50, y: 45 });
  const [hits, setHits] = useState(0);
  const [lastReactionMs, setLastReactionMs] = useState<number | null>(null);
  const targetSpawnTimeRef = useRef<number>(performance.now());

  // Recent event log for clear testing feedback
  const [events, setEvents] = useState<string[]>(['Tap or pinch any phone control']);

  const logEvent = useCallback((label: string) => {
    setEvents((prev) => [label, ...prev].slice(0, 3));
  }, []);

  // Respond directly to SWIPE_LEFT, SWIPE_RIGHT, OPEN_PALM, and SMILE / THUMBS_UP gestures
  const lastSwipeTsRef = useRef<number>(0);
  const prevStoppedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!cameraActive) return;

    const now = performance.now();
    const dynamic = telemetry.hands[0]?.dynamic ?? telemetry.hands[1]?.dynamic ?? 'NONE';

    if ((dynamic === 'SWIPE_LEFT' || dynamic === 'SWIPE_RIGHT') && now - lastSwipeTsRef.current > 650) {
      lastSwipeTsRef.current = now;
      if (screen === 'media') {
        if (dynamic === 'SWIPE_RIGHT') {
          setTrackIdx((i) => (i + 1) % DEMO_TRACKS.length);
          logEvent('Next Track (SWIPE_RIGHT)');
        } else {
          setTrackIdx((i) => (i - 1 + DEMO_TRACKS.length) % DEMO_TRACKS.length);
          logEvent('Prev Track (SWIPE_LEFT)');
        }
      } else {
        if (dynamic === 'SWIPE_RIGHT') {
          setCardIdx((i) => (i + 1) % DEMO_CARDS.length);
          logEvent('Next Card (SWIPE_RIGHT)');
        } else {
          setCardIdx((i) => (i - 1 + DEMO_CARDS.length) % DEMO_CARDS.length);
          logEvent('Prev Card (SWIPE_LEFT)');
        }
      }
    }

    if (telemetry.stoppedByPalm && !prevStoppedRef.current) {
      if (isPlaying) {
        setIsPlaying(false);
        logEvent('Paused Media (OPEN_PALM)');
      } else {
        logEvent('Cursor Frozen (OPEN_PALM)');
      }
    }
    prevStoppedRef.current = telemetry.stoppedByPalm;
  }, [cameraActive, isPlaying, logEvent, screen, telemetry.hands, telemetry.stoppedByPalm]);

  const handleHitTarget = () => {
    const now = performance.now();
    const elapsed = Math.round(now - targetSpawnTimeRef.current);
    targetSpawnTimeRef.current = now;
    const nextHits = hits + 1;
    setHits(nextHits);
    setLastReactionMs(elapsed);
    setTargetPos({
      x: 18 + Math.round(Math.random() * 64),
      y: 20 + Math.round(Math.random() * 60),
    });
    logEvent(`Target Hit #${nextHits} · ${elapsed}ms`);
  };

  const handleSendNote = (text?: string) => {
    const msg = (text ?? noteInput).trim();
    if (!msg) return;
    setSentMessages((prev) => [msg, ...prev].slice(0, 2));
    setNoteInput('');
    logEvent(`Sent "${msg}"`);
  };

  const handleResetField = () => {
    setWifiOn(true);
    setBtOn(true);
    setFlashlightOn(false);
    setDndOn(false);
    setVolume(65);
    setCardIdx(0);
    setHits(0);
    setLastReactionMs(null);
    setNoteInput('');
    setSentMessages(['Hand cursor ready']);
    setEvents(['Phone test field reset']);
  };

  const activeCard = DEMO_CARDS[cardIdx];
  const activeTrack = DEMO_TRACKS[trackIdx];
  const clockLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <section className="glass-surface flex flex-col items-center rounded-2xl p-4">
      <div className="mb-3 flex w-full items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Phone UI Test Field</h2>
          <p className="text-xs text-slate-400">
            Test cursor hover, pinch click &amp; swipe
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetField}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-slate-300 hover:bg-white/[0.08] whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset</span>
        </button>
      </div>

      {/* Smartphone Mockup Frame */}
      <div
        className={`relative flex w-full max-w-[332px] flex-col overflow-hidden rounded-[34px] border-2 bg-[#0b101b] transition-shadow duration-200 ${
          flashlightOn
            ? 'border-amber-300/70 shadow-[0_0_32px_rgba(251,191,36,0.28)]'
            : telemetry.stoppedByPalm
              ? 'border-rose-400/60 shadow-[0_0_24px_rgba(244,63,94,0.2)]'
              : 'border-white/15 shadow-[0_18px_40px_rgba(0,0,0,0.45)]'
        }`}
      >
        {/* Top Phone Status Bar & Speaker Pill */}
        <div className="flex items-center justify-between px-5 pb-2 pt-3 font-mono text-[11px] text-slate-300">
          <span className="tabular-nums font-semibold">{clockLabel}</span>
          <div className="h-4 w-20 rounded-full bg-black/80 border border-white/10" aria-hidden="true" />
          <span className={telemetry.stoppedByPalm ? 'text-rose-300 font-semibold' : 'text-sky-300'}>
            {telemetry.stoppedByPalm ? 'STOP' : cameraActive ? 'LIVE' : 'DEMO'}
          </span>
        </div>

        {/* Phone Main Interactive Body */}
        <div className="flex h-[402px] flex-col justify-between px-4 pb-3 pt-1">
          {screen === 'home' && (
            <div className="flex flex-1 flex-col gap-3">
              {/* 2x2 Big Touch / Pinch Toggles (each >= 48px high) */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setWifiOn((v) => {
                      logEvent(`Wi-Fi ${!v ? 'ON' : 'OFF'}`);
                      return !v;
                    });
                  }}
                  className={`ios-spring flex min-h-[52px] items-center gap-2.5 rounded-2xl border px-3 text-left transition-colors ${
                    wifiOn
                      ? 'border-sky-400/40 bg-sky-400/18 text-sky-100'
                      : 'border-white/10 bg-white/[0.03] text-slate-400 hover:bg-white/[0.06]'
                  }`}
                >
                  <Wifi className="h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold leading-tight">Wi-Fi</div>
                    <div className="font-mono text-[10px] opacity-80">{wifiOn ? 'Connected' : 'Off'}</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBtOn((v) => {
                      logEvent(`Bluetooth ${!v ? 'ON' : 'OFF'}`);
                      return !v;
                    });
                  }}
                  className={`ios-spring flex min-h-[52px] items-center gap-2.5 rounded-2xl border px-3 text-left transition-colors ${
                    btOn
                      ? 'border-indigo-400/40 bg-indigo-400/18 text-indigo-100'
                      : 'border-white/10 bg-white/[0.03] text-slate-400 hover:bg-white/[0.06]'
                  }`}
                >
                  <Bluetooth className="h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold leading-tight">Bluetooth</div>
                    <div className="font-mono text-[10px] opacity-80">{btOn ? 'Active' : 'Off'}</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFlashlightOn((v) => {
                      logEvent(`Flashlight ${!v ? 'ON' : 'OFF'}`);
                      return !v;
                    });
                  }}
                  className={`ios-spring flex min-h-[52px] items-center gap-2.5 rounded-2xl border px-3 text-left transition-colors ${
                    flashlightOn
                      ? 'border-amber-300/50 bg-amber-400/20 text-amber-100'
                      : 'border-white/10 bg-white/[0.03] text-slate-400 hover:bg-white/[0.06]'
                  }`}
                >
                  <Flashlight className="h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold leading-tight">Flashlight</div>
                    <div className="font-mono text-[10px] opacity-80">{flashlightOn ? 'Bright' : 'Off'}</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDndOn((v) => {
                      logEvent(`Focus Mode ${!v ? 'ON' : 'OFF'}`);
                      return !v;
                    });
                  }}
                  className={`ios-spring flex min-h-[52px] items-center gap-2.5 rounded-2xl border px-3 text-left transition-colors ${
                    dndOn
                      ? 'border-emerald-400/40 bg-emerald-400/18 text-emerald-100'
                      : 'border-white/10 bg-white/[0.03] text-slate-400 hover:bg-white/[0.06]'
                  }`}
                >
                  <Moon className="h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold leading-tight">Focus</div>
                    <div className="font-mono text-[10px] opacity-80">{dndOn ? 'Silent' : 'Normal'}</div>
                  </div>
                </button>
              </div>

              {/* Swipeable Card Deck (responds to SWIPE_LEFT / SWIPE_RIGHT & buttons) */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-label="Previous card"
                    onClick={() => {
                      setCardIdx((i) => (i - 1 + DEMO_CARDS.length) % DEMO_CARDS.length);
                      logEvent('Prev Card');
                    }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-slate-200 hover:bg-white/[0.12]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  <div className="min-w-0 flex-1 text-center">
                    <div className="truncate text-xs font-semibold text-slate-100">
                      {activeCard.title}
                    </div>
                    <div className="truncate text-[11px] text-slate-300">
                      {activeCard.detail}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-sky-300">
                      {activeCard.metric} · {cardIdx + 1}/{DEMO_CARDS.length}
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label="Next card"
                    onClick={() => {
                      setCardIdx((i) => (i + 1) % DEMO_CARDS.length);
                      logEvent('Next Card');
                    }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-slate-200 hover:bg-white/[0.12]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Volume Stepper */}
              <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2">
                <button
                  type="button"
                  aria-label="Decrease volume"
                  onClick={() => {
                    setVolume((v) => {
                      const next = Math.max(0, v - 10);
                      logEvent(`Volume ${next}%`);
                      return next;
                    });
                  }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <div className="flex-1">
                  <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
                    <span>Volume</span>
                    <span className="tabular-nums text-slate-100">{volume}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full bg-sky-400 transition-[width] duration-150"
                      style={{ width: `${volume}%` }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Increase volume"
                  onClick={() => {
                    setVolume((v) => {
                      const next = Math.min(100, v + 10);
                      logEvent(`Volume ${next}%`);
                      return next;
                    });
                  }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              {/* Quick Text Input + Quick Reply Test */}
              <div className="flex flex-col gap-1.5 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSendNote();
                    }}
                    placeholder="Test text field..."
                    className="h-9 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400/50 focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Send test note"
                    onClick={() => handleSendNote()}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-400 text-slate-950 hover:bg-sky-300"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleSendNote('Pinch OK')}
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] font-medium text-slate-300 hover:bg-white/[0.1]"
                    >
                      Pinch OK
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSendNote('Smooth!')}
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] font-medium text-slate-300 hover:bg-white/[0.1]"
                    >
                      Smooth!
                    </button>
                  </div>
                  <span className="truncate font-mono text-[10px] text-slate-400">
                    {sentMessages[0]}
                  </span>
                </div>
              </div>
            </div>
          )}

          {screen === 'media' && (
            <div className="flex flex-1 flex-col justify-between py-2">
              <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-sky-500/18 via-indigo-500/12 to-slate-900/60 p-4 text-center">
                <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl border border-white/15 bg-black/30">
                  <Music2 className={`h-9 w-9 ${isPlaying ? 'text-sky-300' : 'text-slate-500'}`} />
                </div>
                <h3 className="mt-3 text-base font-bold text-slate-50">{activeTrack.title}</h3>
                <p className="text-xs text-slate-400">
                  {activeTrack.artist} · {activeTrack.length}
                </p>
                <p className="mt-2 font-mono text-[10px] text-sky-300">
                  {isPlaying ? 'PLAYING · SWIPE TO SKIP' : 'PAUSED · OPEN PALM STOPS'}
                </p>
              </div>

              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  aria-label="Previous track"
                  onClick={() => {
                    setTrackIdx((i) => (i - 1 + DEMO_TRACKS.length) % DEMO_TRACKS.length);
                    logEvent('Previous Track');
                  }}
                  className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-slate-100 hover:bg-white/[0.12]"
                >
                  <SkipBack className="h-5 w-5" />
                </button>

                <button
                  type="button"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  onClick={() => {
                    setIsPlaying((p) => {
                      logEvent(!p ? 'Play Media' : 'Pause Media');
                      return !p;
                    });
                  }}
                  className="ios-spring flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-400 text-slate-950 hover:bg-sky-300"
                >
                  {isPlaying ? <Pause className="h-6 w-6 fill-current" /> : <Play className="h-6 w-6 fill-current" />}
                </button>

                <button
                  type="button"
                  aria-label="Next track"
                  onClick={() => {
                    setTrackIdx((i) => (i + 1) % DEMO_TRACKS.length);
                    logEvent('Next Track');
                  }}
                  className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-slate-100 hover:bg-white/[0.12]"
                >
                  <SkipForward className="h-5 w-5" />
                </button>

                <button
                  type="button"
                  aria-label="Like track"
                  onClick={() => {
                    setLikedTracks((prev) => {
                      const next = !prev[trackIdx];
                      logEvent(next ? `Liked ${activeTrack.title}` : 'Removed Like');
                      return { ...prev, [trackIdx]: next };
                    });
                  }}
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl border transition-colors ${
                    likedTracks[trackIdx]
                      ? 'border-rose-400/50 bg-rose-500/20 text-rose-300'
                      : 'border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/[0.12]'
                  }`}
                >
                  <Heart className={`h-5 w-5 ${likedTracks[trackIdx] ? 'fill-current' : ''}`} />
                </button>
              </div>
            </div>
          )}

          {screen === 'target' && (
            <div className="flex flex-1 flex-col gap-2">
              <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-slate-300">
                <span>Hits: <strong className="text-emerald-300">{hits}</strong></span>
                <span>{lastReactionMs !== null ? `Last: ${lastReactionMs}ms` : 'Pinch the target'}</span>
              </div>

              <div className="relative flex-1 overflow-hidden rounded-2xl border border-white/10 bg-[#070b14]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-20"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, rgba(148,163,184,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.2) 1px, transparent 1px)',
                    backgroundSize: '32px 32px',
                  }}
                />
                <button
                  type="button"
                  onClick={handleHitTarget}
                  style={{
                    left: `${targetPos.x}%`,
                    top: `${targetPos.y}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="ios-spring absolute flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 border-emerald-300 bg-emerald-400/25 text-emerald-100 shadow-[0_0_24px_rgba(52,211,153,0.4)] hover:bg-emerald-400/35"
                >
                  <Crosshair className="h-5 w-5" />
                  <span className="font-mono text-[9px] font-bold">TAP</span>
                </button>
              </div>
            </div>
          )}

          {/* Phone Bottom Navigation Dock */}
          <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-1">
            <button
              type="button"
              onClick={() => setScreen('home')}
              className={`flex h-11 flex-col items-center justify-center rounded-xl text-[10px] font-medium transition-colors ${
                screen === 'home'
                  ? 'bg-sky-400/20 text-sky-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Home className="h-4 w-4" />
              <span className="mt-0.5">Home</span>
            </button>
            <button
              type="button"
              onClick={() => setScreen('media')}
              className={`flex h-11 flex-col items-center justify-center rounded-xl text-[10px] font-medium transition-colors ${
                screen === 'media'
                  ? 'bg-sky-400/20 text-sky-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Music2 className="h-4 w-4" />
              <span className="mt-0.5">Media</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setScreen('target');
                targetSpawnTimeRef.current = performance.now();
              }}
              className={`flex h-11 flex-col items-center justify-center rounded-xl text-[10px] font-medium transition-colors ${
                screen === 'target'
                  ? 'bg-sky-400/20 text-sky-200'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Crosshair className="h-4 w-4" />
              <span className="mt-0.5">Target</span>
            </button>
          </div>
        </div>

        {/* Home Indicator Bar */}
        <div className="flex justify-center pb-2.5 pt-0.5">
          <div className="h-1 w-24 rounded-full bg-white/20" aria-hidden="true" />
        </div>
      </div>

      {/* Live Phone Action Log */}
      <div className="mt-3 w-full border-t border-white/10 pt-2.5 font-mono text-[11px] text-slate-400">
        <div className="flex items-center justify-between text-slate-300">
          <span>Last Event</span>
          <span className="truncate text-sky-300">{events[0]}</span>
        </div>
        {events[1] && (
          <div className="mt-0.5 truncate text-[10px] text-slate-500">
            Previous: {events[1]}
          </div>
        )}
      </div>
    </section>
  );
}
