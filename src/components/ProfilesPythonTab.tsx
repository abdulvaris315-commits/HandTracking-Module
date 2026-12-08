import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Laptop,
  Plus,
  Smartphone,
  Terminal,
  Trash2,
} from 'lucide-react';
import type {
  ControllerProfile,
  SavedTelemetryClip,
  StorageState,
} from '../types/controller';
import {
  generateHandControllerPython,
  generateMacLinuxInstallerSh,
  generateRequirementsTxt,
  generateSwiftPackageSnippet,
  generateWindowsInstallerBat,
  PIP_INSTALL_CMD,
} from '../utils/pythonGenerator';
import { isStorageRestricted } from '../utils/storage';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfilesPythonTabProps {
  storage: StorageState;
  activeProfile: ControllerProfile;
  onSelectProfile: (id: string) => void;
  onCreateProfile: (name: string) => void;
  onRenameProfile: (id: string, name: string) => void;
  onDeleteProfile: (id: string) => void;
  onDeleteClip: (clipId: string) => void;
}

export function ProfilesPythonTab({
  storage,
  activeProfile,
  onSelectProfile,
  onCreateProfile,
  onRenameProfile,
  onDeleteProfile,
  onDeleteClip,
}: ProfilesPythonTabProps) {
  const [newProfileName, setNewProfileName] = useState('');
  const [copiedState, setCopiedState] = useState<'none' | 'script' | 'pip'>('none');
  const [selectedClipId, setSelectedClipId] = useState<string | null>(
    storage.savedClips[0]?.id ?? null
  );

  const pythonCode = useMemo(
    () => generateHandControllerPython(activeProfile),
    [activeProfile]
  );

  const selectedClip: SavedTelemetryClip | null =
    storage.savedClips.find((c) => c.id === selectedClipId) ??
    storage.savedClips[0] ??
    null;

  const copyText = async (text: string, kind: 'script' | 'pip') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedState(kind);
      window.setTimeout(() => setCopiedState('none'), 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedState(kind);
      window.setTimeout(() => setCopiedState('none'), 2000);
    }
  };

  const downloadFile = (content: string, filename: string, mime = 'text/plain') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportClipJson = (clip: SavedTelemetryClip) => {
    downloadFile(
      JSON.stringify(clip, null, 2),
      `vision_telemetry_${clip.durationSec}s.json`,
      'application/json'
    );
  };

  const handleAddProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newProfileName.trim();
    if (!trimmed) return;
    onCreateProfile(trimmed);
    setNewProfileName('');
  };

  const restricted = isStorageRestricted();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-50">
          Install App, Desktop Game/Cursor Driver & Profiles
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          {restricted
            ? 'Browser storage is restricted; running with safe in-memory persistence.'
            : 'Install Kinetix as a standalone app or run the zero-delay OS bridge to control your PC cursor and external games.'}
        </p>
      </div>

      {/* Install Options Row: Standalone PWA + Local OS Cursor & Game Bridge */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="glass-surface rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Smartphone className="h-4 w-4 text-sky-400" />
              <h2>Install Standalone App (PWA)</h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Install Kinetix directly to your desktop or home screen for instant launch, full-screen tracking window, offline caching, and saved custom game presets.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <PWAInstallButton variant="card" />
            <span className="font-mono text-[11px] text-slate-500">
              Chrome · Edge · macOS · iOS · Android
            </span>
          </div>
        </section>

        <section className="glass-surface rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Laptop className="h-4 w-4 text-emerald-400" />
              <h2>Install PC Game & OS Mouse Driver</h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              Download the synced <span className="font-mono text-sky-300">kinetix_controller.py</span> plus your OS installer script to control your real desktop cursor and play any PC game with zero delay.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadFile(pythonCode, 'kinetix_controller.py', 'text/x-python')}
              className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-400 px-3.5 text-xs font-semibold text-slate-950 hover:bg-sky-300 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>kinetix_controller.py</span>
            </button>
            <button
              type="button"
              onClick={() => downloadFile(generateWindowsInstallerBat(), 'install_windows.bat')}
              className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 hover:bg-white/[0.1] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-sky-300" />
              <span>Windows .bat</span>
            </button>
            <button
              type="button"
              onClick={() => downloadFile(generateMacLinuxInstallerSh(), 'install_mac_linux.sh')}
              className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 hover:bg-white/[0.1] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-emerald-300" />
              <span>macOS / Linux .sh</span>
            </button>
            <button
              type="button"
              onClick={() => downloadFile(generateRequirementsTxt(), 'requirements.txt')}
              className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 hover:bg-white/[0.1] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-amber-300" />
              <span>requirements.txt</span>
            </button>
            <button
              type="button"
              onClick={() => downloadFile(generateSwiftPackageSnippet(), 'Package.swift')}
              className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 hover:bg-white/[0.1] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-violet-300" />
              <span>iOS Package.swift</span>
            </button>
          </div>
        </section>
      </div>

      {/* Saved Profiles + Recorded Telemetry Clips */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] items-start">
        <section className="glass-surface rounded-2xl p-5">
          <div className="flex items-center justify-between border-b border-white/8 pb-3">
            <h2 className="text-sm font-semibold text-slate-100">
              Saved Game & Cursor Profiles
            </h2>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {storage.profiles.length} saved
            </span>
          </div>

          <div className="mt-3.5 space-y-2">
            {storage.profiles.map((p) => {
              const active = p.id === activeProfile.id;
              return (
                <div
                  key={p.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 transition-colors ${
                    active
                      ? 'border-sky-400/45 bg-sky-400/12'
                      : 'border-white/8 bg-white/[0.025] hover:bg-white/[0.05]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectProfile(p.id)}
                    className="flex-1 text-left min-w-0"
                  >
                    <div className="truncate text-sm font-semibold text-slate-100">
                      {p.name}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                      {p.handMode}-Hand · {p.sensitivity.preset} · {p.bindings.filter((b) => b.enabled).length} controls
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {active && (
                      <input
                        type="text"
                        value={p.name}
                        onChange={(e) => onRenameProfile(p.id, e.target.value)}
                        aria-label="Rename active profile"
                        className="w-32 rounded-lg border border-white/10 bg-slate-950/70 px-2 py-1 text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
                      />
                    )}
                    {storage.profiles.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteProfile(p.id)}
                        aria-label={`Delete profile ${p.name}`}
                        className="ios-spring inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleAddProfile} className="mt-4 flex gap-2">
            <input
              type="text"
              value={newProfileName}
              onChange={(e) => setNewProfileName(e.target.value)}
              placeholder="New game profile name (clones active)..."
              maxLength={44}
              className="flex-1 rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
            <button
              type="submit"
              className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-400 px-3.5 text-xs font-semibold text-slate-950 hover:bg-sky-300 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Save Profile</span>
            </button>
          </form>
        </section>

        {/* Recorded Telemetry Clips */}
        <section className="glass-surface rounded-2xl p-5">
          <div className="flex items-center justify-between border-b border-white/8 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Recorded Vision Telemetry Clips
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Inspect steering curves, throttle/brake output, blinks, and expression counts.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {storage.savedClips.length} clips
            </span>
          </div>

          {storage.savedClips.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No telemetry clips recorded yet. Start the camera in Vision Tracker and click{' '}
              <span className="font-mono text-sky-300">Record</span>.
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {storage.savedClips.map((clip) => {
                  const active = selectedClip?.id === clip.id;
                  return (
                    <div
                      key={clip.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 transition-colors ${
                        active
                          ? 'border-sky-400/45 bg-sky-400/12'
                          : 'border-white/8 bg-white/[0.02] hover:bg-white/[0.05]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedClipId(clip.id)}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="truncate text-xs font-semibold text-slate-100">
                          {clip.label}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                          Avg {clip.avgSteeringDeg}° · Peak {clip.peakSteeringDeg}°
                          {clip.blinkCount !== undefined ? ` · ${clip.blinkCount} blinks` : ''}
                          {' '}· {clip.telemetrySamples.length} samples
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteClip(clip.id)}
                        aria-label="Delete telemetry clip"
                        className="ios-spring inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {selectedClip && (
                <div className="rounded-xl border border-white/8 bg-slate-950/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-mono text-xs tabular-nums text-slate-200">
                      {selectedClip.label} · Avg {selectedClip.avgSteeringDeg}° · Peak {selectedClip.peakSteeringDeg}°
                    </div>
                    <button
                      type="button"
                      onClick={() => exportClipJson(selectedClip)}
                      className="font-mono text-[11px] text-sky-300 hover:text-sky-200"
                    >
                      Export Clip JSON
                    </button>
                  </div>

                  <TelemetrySparkline clip={selectedClip} />

                  <div className="border-t border-white/8 pt-2.5 font-mono text-[11px] text-slate-400">
                    <span className="text-slate-300">Event Counts: </span>
                    {Object.keys(selectedClip.gestureCounts).length > 0
                      ? Object.entries(selectedClip.gestureCounts)
                          .map(([g, c]) => `${g} (${c})`)
                          .join(' · ')
                      : 'No gestures or expressions logged during clip'}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Live Synced kinetix_controller.py Code Viewer */}
      <section className="glass-surface rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Live Synced <span className="font-mono text-sky-300">kinetix_controller.py</span>
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-slate-400">
              {activeProfile.name} · {activeProfile.handMode}-Hand + Face · Open Palm STOP: {activeProfile.palmStopDefault ? 'ON' : 'OFF'} · Cursor Gain {(activeProfile.sensitivity.cursorGain ?? 1.45).toFixed(2)}x
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => copyText(PIP_INSTALL_CMD, 'pip')}
              className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 hover:bg-white/[0.1] whitespace-nowrap shrink-0"
            >
              {copiedState === 'pip' ? (
                <Check className="h-3.5 w-3.5 text-emerald-300" />
              ) : (
                <Terminal className="h-3.5 w-3.5 text-sky-400" />
              )}
              <span>{copiedState === 'pip' ? 'Copied pip' : 'Copy pip install'}</span>
            </button>

            <button
              type="button"
              onClick={() => copyText(pythonCode, 'script')}
              className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 hover:bg-white/[0.1] whitespace-nowrap shrink-0"
            >
              {copiedState === 'script' ? (
                <Check className="h-3.5 w-3.5 text-emerald-300" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedState === 'script' ? 'Copied Script' : 'Copy'}</span>
            </button>

            <button
              type="button"
              onClick={() => downloadFile(pythonCode, 'kinetix_controller.py', 'text/x-python')}
              className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-400 px-3.5 text-xs font-semibold text-slate-950 hover:bg-sky-300 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download .py</span>
            </button>
          </div>
        </div>

        <div className="bg-[#06080d] px-5 py-4 overflow-x-auto max-h-[520px] overflow-y-auto">
          <pre className="font-mono text-xs leading-relaxed text-slate-200">
            <code>{pythonCode}</code>
          </pre>
        </div>
      </section>
    </div>
  );
}

function TelemetrySparkline({ clip }: { clip: SavedTelemetryClip }) {
  const samples = clip.telemetrySamples;
  if (samples.length < 2) {
    return (
      <div className="flex h-28 items-center justify-center rounded-lg border border-white/6 bg-slate-900/40 font-mono text-[11px] text-slate-500">
        Clip duration too short for trace graph
      </div>
    );
  }

  const w = 480;
  const h = 112;
  const stepX = w / (samples.length - 1);

  const steerPoints = samples
    .map((s, i) => {
      const x = i * stepX;
      const y = h * 0.5 - (Math.max(-90, Math.min(90, s.steer)) / 90) * (h * 0.42);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const throttlePoints = samples
    .map((s, i) => {
      const x = i * stepX;
      const y = h - 8 - s.throttle * (h * 0.35);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-28 w-full rounded-lg border border-white/6 bg-slate-900/50">
        <line x1="0" y1={h * 0.5} x2={w} y2={h * 0.5} stroke="rgba(148,163,184,0.18)" strokeDasharray="4 4" />
        <polyline fill="none" stroke="#34d399" strokeWidth="1.5" strokeOpacity="0.65" points={throttlePoints} />
        <polyline fill="none" stroke="#38bdf8" strokeWidth="2" points={steerPoints} />
      </svg>
      <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-slate-500">
        <span>Blue: Steering (-90° to +90°) · Green: Throttle</span>
        <span>0.0s → {clip.durationSec}s</span>
      </div>
    </div>
  );
}
