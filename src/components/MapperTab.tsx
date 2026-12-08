import { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Download,
  Hand,
  Keyboard,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ActionName,
  BindingRule,
  ControllerProfile,
  ControllerTelemetry,
  GamePresetId,
  GestureTrigger,
  HandScope,
  KeyCode,
  SensitivityConfig,
  SensitivityPreset,
} from '../types/controller';
import {
  GAME_PRESETS,
  getPresetTemplate,
  SENSITIVITY_PRESETS,
  validateProfileJson,
} from '../utils/storage';

interface MapperTabProps {
  profile: ControllerProfile;
  telemetry: ControllerTelemetry;
  onUpdateProfile: (updater: (prev: ControllerProfile) => ControllerProfile) => void;
  onImportProfile: (profile: ControllerProfile) => void;
  onCalibrateCenter: () => void;
}

const PRESET_LABELS: { id: SensitivityPreset; label: string; desc: string }[] = [
  { id: 'smooth', label: 'Smooth', desc: 'Silky steady cursor & mesh' },
  { id: 'balanced', label: 'Balanced', desc: 'Zero-jitter general control' },
  { id: 'snappy', label: 'Snappy', desc: 'Instant low-latency games' },
  { id: 'custom', label: 'Custom', desc: 'Manual slider tuning' },
];

const HAND_SCOPES: HandScope[] = ['ANY', 'HAND_1', 'HAND_2', 'DUAL', 'FACE', 'BODY'];
const TRIGGERS: GestureTrigger[] = [
  'OPEN_PALM',
  'PINCH',
  'FIST',
  'POINT',
  'THUMBS_UP',
  'THUMB_DOWN',
  'VICTORY',
  'I_LOVE_YOU',
  'WHEEL_TILT',
  'SWIPE_LEFT',
  'SWIPE_RIGHT',
  'PULL_BACK',
  'PUSH_FORWARD',
  'SMILE',
  'SURPRISED',
  'ANGRY_FROWN',
  'MOUTH_OPEN',
  'BROW_RAISE',
  'WINK_LEFT',
  'WINK_RIGHT',
  'BLINK_BOTH',
  'CHEEK_PUFF',
  'PUCKER',
  'HEAD_TILT_LEFT',
  'HEAD_TILT_RIGHT',
  'HEAD_NOD',
  'HEAD_SHAKE',
  'BODY_LEAN_LEFT',
  'BODY_LEAN_RIGHT',
  'HANDS_UP',
  'CROUCH',
];

const QUICK_KEY_OPTIONS: KeyCode[] = [
  'NONE',
  'CURSOR_MOVE',
  'MOUSE_LEFT',
  'MOUSE_RIGHT',
  'SCROLL_UP',
  'SCROLL_DOWN',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyE',
  'KeyR',
  'KeyF',
  'KeyQ',
  'KeyZ',
  'KeyX',
  'KeyJ',
  'KeyK',
  'KeyL',
  'KeyU',
  'KeyI',
  'Space',
  'ShiftLeft',
  'ControlLeft',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Enter',
  'Escape',
];

const ACTIONS: ActionName[] = [
  'STOP',
  'CURSOR_MOVE',
  'MOUSE_LEFT',
  'MOUSE_RIGHT',
  'SCROLL_UP',
  'SCROLL_DOWN',
  'STEER',
  'GAS',
  'BRAKE',
  'NITRO',
  'FIRE',
  'SHIELD',
  'JUMP',
  'ATTACK',
  'CUSTOM',
];

export function MapperTab({
  profile,
  telemetry,
  onUpdateProfile,
  onImportProfile,
  onCalibrateCenter,
}: MapperTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importStatus, setImportStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [capturingRuleId, setCapturingRuleId] = useState<string | null>(null);

  // Interactive physical keyboard capture for any game key
  useEffect(() => {
    if (!capturingRuleId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturingRuleId(null);
        return;
      }
      onUpdateProfile((p) => ({
        ...p,
        gamePreset: 'custom',
        bindings: p.bindings.map((b) =>
          b.id === capturingRuleId ? { ...b, key: e.code } : b
        ),
        updatedAt: new Date().toISOString(),
      }));
      setCapturingRuleId(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturingRuleId, onUpdateProfile]);

  const applyGamePreset = (presetId: Exclude<GamePresetId, 'custom'>) => {
    const tpl = getPresetTemplate(presetId);
    onUpdateProfile((p) => ({
      ...p,
      gamePreset: tpl.id,
      handMode: tpl.handMode,
      palmStopDefault: true,
      bindings: tpl.bindings.map((b) => ({ ...b })),
      updatedAt: new Date().toISOString(),
    }));
  };

  const setSensitivityPreset = (preset: SensitivityPreset) => {
    if (preset === 'custom') {
      onUpdateProfile((p) => ({
        ...p,
        sensitivity: { ...p.sensitivity, preset: 'custom' },
        updatedAt: new Date().toISOString(),
      }));
      return;
    }
    const vals = SENSITIVITY_PRESETS[preset];
    onUpdateProfile((p) => ({
      ...p,
      sensitivity: { preset, ...vals },
      updatedAt: new Date().toISOString(),
    }));
  };

  const updateSensitivity = <K extends keyof Omit<SensitivityConfig, 'preset'>>(
    key: K,
    value: number
  ) => {
    onUpdateProfile((p) => ({
      ...p,
      sensitivity: {
        ...p.sensitivity,
        preset: 'custom',
        [key]: value,
      },
      updatedAt: new Date().toISOString(),
    }));
  };

  const togglePalmStopDefault = () => {
    onUpdateProfile((p) => {
      const next = !p.palmStopDefault;
      const hasStop = p.bindings.some((b) => b.trigger === 'OPEN_PALM' && b.action === 'STOP');
      let bindings = p.bindings.map((b) =>
        b.trigger === 'OPEN_PALM' && b.action === 'STOP' ? { ...b, enabled: next } : b
      );
      if (next && !hasStop) {
        bindings = [
          {
            id: `stop-${Date.now()}`,
            handScope: 'ANY',
            trigger: 'OPEN_PALM',
            key: 'NONE',
            action: 'STOP',
            enabled: true,
          },
          ...bindings,
        ];
      }
      return {
        ...p,
        palmStopDefault: next,
        bindings,
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const updateBinding = (id: string, patch: Partial<BindingRule>) => {
    onUpdateProfile((p) => ({
      ...p,
      gamePreset: 'custom',
      bindings: p.bindings.map((b) => (b.id === id ? { ...b, ...patch } : b)),
      updatedAt: new Date().toISOString(),
    }));
  };

  const addBinding = () => {
    const newRule: BindingRule = {
      id: `rule-${Date.now()}`,
      handScope: profile.handMode === 1 ? 'HAND_1' : 'ANY',
      trigger: 'PINCH',
      key: 'Space',
      action: 'CUSTOM',
      enabled: true,
    };
    onUpdateProfile((p) => ({
      ...p,
      gamePreset: 'custom',
      bindings: [...p.bindings, newRule],
      updatedAt: new Date().toISOString(),
    }));
  };

  const removeBinding = (id: string) => {
    onUpdateProfile((p) => ({
      ...p,
      gamePreset: 'custom',
      bindings: p.bindings.filter((b) => b.id !== id),
      updatedAt: new Date().toISOString(),
    }));
  };

  const resetCurrentPreset = () => {
    const targetId = profile.gamePreset === 'custom' ? 'desktop_cursor' : profile.gamePreset;
    applyGamePreset(targetId);
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(profile, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_controls.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = validateProfileJson(String(reader.result ?? ''));
      if (result.ok) {
        onImportProfile(result.profile);
        setImportStatus({ ok: true, msg: `Imported "${result.profile.name}" (${result.profile.bindings.length} bindings).` });
      } else {
        setImportStatus({ ok: false, msg: result.error });
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const { sensitivity } = profile;

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-50">
            Gesture Controls & Game Presets
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Active Profile: <span className="text-slate-200 font-medium">{profile.name}</span> · {profile.handMode}-Hand Mode · <span className="font-mono text-rose-300">OPEN_PALM = STOP</span> default active across presets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onCalibrateCenter}
            className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.1]"
          >
            <Crosshair className="h-3.5 w-3.5 text-sky-400" />
            <span>Calibrate ({telemetry.calibratedOffset.toFixed(0)}°)</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.1]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-400 px-3.5 text-xs font-semibold text-slate-950 hover:bg-sky-300"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Import JSON</span>
          </button>
        </div>
      </div>

      {importStatus && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-mono ${
            importStatus.ok
              ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-400/35 bg-rose-500/10 text-rose-200'
          }`}
        >
          {importStatus.msg}
        </div>
      )}

      {/* Dedicated Game Controls Presets */}
      <section className="glass-surface rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Dedicated Game & Cursor Control Presets
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Pick a game genre to load tailored keys and mouse actions immediately, then customize any gesture below.
            </p>
          </div>

          {/* Universal Default Safety Gesture Switch */}
          <button
            type="button"
            onClick={togglePalmStopDefault}
            className={`ios-spring inline-flex h-9 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
              profile.palmStopDefault
                ? 'border-rose-400/45 bg-rose-500/15 text-rose-200'
                : 'border-white/10 bg-white/[0.04] text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>Open Palm = STOP ({profile.palmStopDefault ? 'Default ON' : 'OFF'})</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {GAME_PRESETS.map((tpl) => {
            const active = profile.gamePreset === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyGamePreset(tpl.id)}
                className={`ios-spring flex flex-col justify-between rounded-xl border p-3.5 text-left ${
                  active
                    ? 'border-sky-400/55 bg-sky-400/15 text-slate-50'
                    : 'border-white/8 bg-white/[0.025] text-slate-300 hover:bg-white/[0.06]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100">{tpl.name}</span>
                    <span className="font-mono text-[10px] text-sky-300">{tpl.handMode}H</span>
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-slate-400">
                    {tpl.gamesHint}
                  </div>
                </div>
                <p className="mt-2.5 text-[11px] leading-relaxed text-slate-400">
                  {tpl.summary}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Interactive Gesture-to-Key / Mouse Controls Matrix */}
      <section className="glass-surface rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Custom Gesture & Expression Controls
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Click any <span className="font-mono text-sky-300">Bind Key</span> button and press any physical keyboard key, or choose a mouse/cursor action.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetCurrentPreset}
              className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-300 hover:bg-white/[0.09]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Preset</span>
            </button>
            <button
              type="button"
              onClick={addBinding}
              className="ios-spring inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-400/20 border border-sky-400/40 px-3.5 text-xs font-semibold text-sky-200 hover:bg-sky-400/30"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Control</span>
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/8 font-mono text-[11px] text-slate-400">
                <th className="py-2.5 pr-3 font-medium">On</th>
                <th className="py-2.5 pr-3 font-medium">Source</th>
                <th className="py-2.5 pr-3 font-medium">Gesture / Expression</th>
                <th className="py-2.5 pr-3 font-medium">Output Key / Mouse</th>
                <th className="py-2.5 pr-3 font-medium">Action Role</th>
                <th className="py-2.5 text-right font-medium">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {profile.bindings.map((rule) => {
                const isDefaultStop = rule.trigger === 'OPEN_PALM' && rule.action === 'STOP';
                const isTriggered =
                  rule.enabled &&
                  ((isDefaultStop && telemetry.stoppedByPalm) ||
                    (telemetry.activeKeys.includes(rule.key) &&
                      telemetry.activeActions.includes(rule.action)));
                const isCapturing = capturingRuleId === rule.id;
                const keyOptions = QUICK_KEY_OPTIONS.includes(rule.key)
                  ? QUICK_KEY_OPTIONS
                  : [rule.key, ...QUICK_KEY_OPTIONS];

                return (
                  <tr
                    key={rule.id}
                    className={`transition-colors ${
                      isTriggered
                        ? isDefaultStop
                          ? 'bg-rose-500/15'
                          : 'bg-sky-400/12'
                        : 'hover:bg-white/[0.02]'
                    }`}
                  >
                    <td className="py-2.5 pr-3">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) => updateBinding(rule.id, { enabled: e.target.checked })}
                        aria-label={`Enable rule ${rule.trigger}`}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-sky-400"
                      />
                    </td>
                    <td className="py-2.5 pr-3">
                      <select
                        value={rule.handScope}
                        onChange={(e) =>
                          updateBinding(rule.id, { handScope: e.target.value as HandScope })
                        }
                        className="rounded-lg border border-white/10 bg-slate-900/90 px-2.5 py-1.5 font-mono text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
                      >
                        {HAND_SCOPES.map((sc) => (
                          <option key={sc} value={sc}>
                            {sc}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <select
                          value={rule.trigger}
                          onChange={(e) =>
                            updateBinding(rule.id, { trigger: e.target.value as GestureTrigger })
                          }
                          className="rounded-lg border border-white/10 bg-slate-900/90 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
                        >
                          {TRIGGERS.map((tr) => (
                            <option key={tr} value={tr}>
                              {tr}
                            </option>
                          ))}
                        </select>
                        {isDefaultStop && (
                          <span className="font-mono text-[10px] text-rose-300">Default</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-1.5">
                        <select
                          value={rule.key}
                          onChange={(e) => updateBinding(rule.id, { key: e.target.value })}
                          className="rounded-lg border border-white/10 bg-slate-900/90 px-2.5 py-1.5 font-mono text-xs text-sky-200 focus:border-sky-400 focus:outline-none"
                        >
                          {keyOptions.map((kc) => (
                            <option key={kc} value={kc}>
                              {kc}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setCapturingRuleId(isCapturing ? null : rule.id)
                          }
                          title="Click then press any keyboard key to bind"
                          className={`ios-spring inline-flex h-7 items-center gap-1 rounded-lg border px-2 font-mono text-[10px] whitespace-nowrap ${
                            isCapturing
                              ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                              : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1]'
                          }`}
                        >
                          <Keyboard className="h-3 w-3" />
                          <span>{isCapturing ? 'Press key...' : 'Bind'}</span>
                        </button>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <select
                        value={rule.action}
                        onChange={(e) =>
                          updateBinding(rule.id, { action: e.target.value as ActionName })
                        }
                        className={`rounded-lg border border-white/10 bg-slate-900/90 px-2.5 py-1.5 font-mono text-xs focus:border-sky-400 focus:outline-none ${
                          rule.action === 'STOP' ? 'text-rose-300' : 'text-amber-200'
                        }`}
                      >
                        {ACTIONS.map((ac) => (
                          <option key={ac} value={ac}>
                            {ac}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => removeBinding(rule.id)}
                        aria-label="Delete binding"
                        className="ios-spring inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom Grid: Smoothness & Response Calibration + Live Signal Diagnostics */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <section className="glass-surface rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-3.5">
            <h2 className="text-sm font-semibold text-slate-100">
              One-Euro Smoothing, Cursor & Action Latency
            </h2>
            <div className="flex items-center rounded-xl border border-white/10 bg-white/[0.03] p-1">
              <button
                type="button"
                onClick={() =>
                  onUpdateProfile((p) => ({ ...p, handMode: 1, updatedAt: new Date().toISOString() }))
                }
                className={`ios-spring rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  profile.handMode === 1 ? 'bg-slate-100 text-slate-950' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                1-Hand
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateProfile((p) => ({ ...p, handMode: 2, updatedAt: new Date().toISOString() }))
                }
                className={`ios-spring rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  profile.handMode === 2 ? 'bg-slate-100 text-slate-950' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                2-Hand
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PRESET_LABELS.map((p) => {
              const active = sensitivity.preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSensitivityPreset(p.id)}
                  className={`ios-spring rounded-xl border p-3 text-left ${
                    active
                      ? 'border-sky-400/50 bg-sky-400/15 text-slate-50'
                      : 'border-white/8 bg-white/[0.025] text-slate-300 hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="text-xs font-semibold">{p.label}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400 leading-snug">{p.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="ema-slider" className="text-slate-300 font-medium">
                  One-Euro Responsiveness
                </label>
                <span className="font-mono tabular-nums text-sky-300">
                  {sensitivity.emaAlpha.toFixed(2)}
                </span>
              </div>
              <input
                id="ema-slider"
                type="range"
                min={0.15}
                max={0.85}
                step={0.01}
                value={sensitivity.emaAlpha}
                onChange={(e) => updateSensitivity('emaAlpha', parseFloat(e.target.value))}
                className="precision-slider w-full"
              />
              <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
                <span>0.15 Silky Steady</span>
                <span>0.85 Instant Raw</span>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="cursor-gain-slider" className="text-slate-300 font-medium">
                  Cursor Reach / Gain
                </label>
                <span className="font-mono tabular-nums text-sky-300">
                  {(sensitivity.cursorGain ?? 1.45).toFixed(2)}x
                </span>
              </div>
              <input
                id="cursor-gain-slider"
                type="range"
                min={0.8}
                max={2.2}
                step={0.05}
                value={sensitivity.cursorGain ?? 1.45}
                onChange={(e) => updateSensitivity('cursorGain', parseFloat(e.target.value))}
                className="precision-slider w-full"
              />
              <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
                <span>0.8x Fine Aim</span>
                <span>2.2x Fast Reach</span>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="pinch-slider" className="text-slate-300 font-medium">
                  Pinch Click Threshold
                </label>
                <span className="font-mono tabular-nums text-sky-300">
                  {sensitivity.pinchThreshold.toFixed(2)}
                </span>
              </div>
              <input
                id="pinch-slider"
                type="range"
                min={0.18}
                max={0.55}
                step={0.01}
                value={sensitivity.pinchThreshold}
                onChange={(e) => updateSensitivity('pinchThreshold', parseFloat(e.target.value))}
                className="precision-slider w-full"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="deadzone-slider" className="text-slate-300 font-medium">
                  Steering Deadzone
                </label>
                <span className="font-mono tabular-nums text-sky-300">
                  {sensitivity.steeringDeadzone.toFixed(1)}°
                </span>
              </div>
              <input
                id="deadzone-slider"
                type="range"
                min={2}
                max={20}
                step={0.5}
                value={sensitivity.steeringDeadzone}
                onChange={(e) => updateSensitivity('steeringDeadzone', parseFloat(e.target.value))}
                className="precision-slider w-full"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="swipe-slider" className="text-slate-300 font-medium">
                  Swipe Velocity Threshold
                </label>
                <span className="font-mono tabular-nums text-sky-300">
                  {sensitivity.swipeVelocityThreshold.toFixed(2)} u/s
                </span>
              </div>
              <input
                id="swipe-slider"
                type="range"
                min={0.6}
                max={2.6}
                step={0.05}
                value={sensitivity.swipeVelocityThreshold}
                onChange={(e) => updateSensitivity('swipeVelocityThreshold', parseFloat(e.target.value))}
                className="precision-slider w-full"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="face-thresh-slider" className="text-slate-300 font-medium">
                  Face Expression Threshold
                </label>
                <span className="font-mono tabular-nums text-emerald-300">
                  {Math.round(sensitivity.faceExpressionThreshold * 100)}%
                </span>
              </div>
              <input
                id="face-thresh-slider"
                type="range"
                min={0.25}
                max={0.8}
                step={0.01}
                value={sensitivity.faceExpressionThreshold}
                onChange={(e) => updateSensitivity('faceExpressionThreshold', parseFloat(e.target.value))}
                className="precision-slider w-full"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label htmlFor="debounce-slider" className="text-slate-300 font-medium">
                  Swipe / Nod Cooldown Debounce
                </label>
                <span className="font-mono tabular-nums text-sky-300">
                  {sensitivity.debounceMs} ms
                </span>
              </div>
              <input
                id="debounce-slider"
                type="range"
                min={80}
                max={650}
                step={10}
                value={sensitivity.debounceMs}
                onChange={(e) => updateSensitivity('debounceMs', parseInt(e.target.value, 10))}
                className="precision-slider w-full"
              />
            </div>
          </div>
        </section>

        {/* Live Signal Diagnostics */}
        <section className="glass-surface rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-white/8 pb-3.5">
              <h2 className="text-sm font-semibold text-slate-100">
                Live Signal & Action Monitor
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {telemetry.fps} FPS · {telemetry.handCount}H
              </span>
            </div>

            <div className="mt-4 space-y-3.5 font-mono text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Safety State</span>
                <span className={telemetry.stoppedByPalm ? 'text-rose-300 font-bold' : 'text-emerald-300'}>
                  {telemetry.stoppedByPalm ? 'STOPPED (OPEN PALM)' : 'ACTIVE'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Cursor Pos</span>
                <span className="text-slate-200">
                  {Math.round(telemetry.cursor.x * 100)}%, {Math.round(telemetry.cursor.y * 100)}%
                  {telemetry.cursor.clicking ? ' · CLICK' : ''}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Steering Angle</span>
                <span className="text-slate-100 font-semibold">
                  {telemetry.steeringAngle >= 0 ? '+' : ''}
                  {telemetry.steeringAngle.toFixed(1)}°
                </span>
              </div>

              {[1, 2].map((id) => {
                const hand = telemetry.hands.find((h) => h.id === id);
                return (
                  <div key={id} className="border-t border-white/8 pt-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className={id === 1 ? 'text-sky-300 font-semibold' : 'text-amber-300 font-semibold'}>
                        <Hand className="inline h-3 w-3 mr-1" />
                        Hand {id}
                      </span>
                      <span className="text-slate-200">
                        {hand ? `${hand.pose} · ${hand.dynamic}` : 'No signal'}
                      </span>
                    </div>
                    {hand && (
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>Pinch {hand.pinchDist.toFixed(2)}</span>
                        <span>vel {hand.velocity.dx.toFixed(1)}, {hand.velocity.dy.toFixed(1)}</span>
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="border-t border-white/8 pt-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-emerald-300 font-semibold">Face (478 pts)</span>
                  <span className="text-slate-200">
                    {telemetry.face?.detected
                      ? `${telemetry.face.expression} · ${telemetry.face.gaze}`
                      : 'No face'}
                  </span>
                </div>
                {telemetry.face?.detected && (
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Head Y/P/R</span>
                    <span className="text-slate-200">
                      {telemetry.face.headPose.yaw.toFixed(0)}° / {telemetry.face.headPose.pitch.toFixed(0)}° / {telemetry.face.headPose.roll.toFixed(0)}°
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 border-t border-white/8 pt-3 font-mono text-[11px] text-slate-400">
            Emitted Outputs:{' '}
            <span className="text-slate-100">
              {telemetry.activeKeys.length ? telemetry.activeKeys.join(' + ') : telemetry.stoppedByPalm ? 'ALL RELEASED' : 'None'}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
