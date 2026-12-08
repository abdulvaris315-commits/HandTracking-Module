import type {
  BindingRule,
  ControllerProfile,
  GamePresetId,
  GamePresetTemplate,
  SavedTelemetryClip,
  SensitivityConfig,
  SensitivityPreset,
  StorageState,
} from '../types/controller';

const STORAGE_KEY = 'kinetix_vision_controller_v4';

export const SENSITIVITY_PRESETS: Record<Exclude<SensitivityPreset, 'custom'>, Omit<SensitivityConfig, 'preset'>> = {
  smooth: {
    emaAlpha: 0.30,
    pinchThreshold: 0.34,
    steeringDeadzone: 8.5,
    swipeVelocityThreshold: 1.5,
    debounceMs: 280,
    faceExpressionThreshold: 0.50,
    cursorGain: 1.25,
  },
  balanced: {
    emaAlpha: 0.48,
    pinchThreshold: 0.31,
    steeringDeadzone: 5.5,
    swipeVelocityThreshold: 1.2,
    debounceMs: 210,
    faceExpressionThreshold: 0.42,
    cursorGain: 1.45,
  },
  snappy: {
    emaAlpha: 0.72,
    pinchThreshold: 0.29,
    steeringDeadzone: 3.0,
    swipeVelocityThreshold: 0.90,
    debounceMs: 140,
    faceExpressionThreshold: 0.35,
    cursorGain: 1.70,
  },
};

export const GAME_PRESETS: GamePresetTemplate[] = [
  {
    id: 'desktop_cursor',
    name: 'Desktop Cursor & Media',
    gamesHint: 'OS Mouse · Browser · Presentation',
    handMode: 1,
    summary: 'Index finger glides cursor smoothly · Pinch clicks/drags · Open Palm stops & freezes cursor immediately.',
    bindings: [
      { id: 'dc-stop', handScope: 'ANY', trigger: 'OPEN_PALM', key: 'NONE', action: 'STOP', enabled: true },
      { id: 'dc-move', handScope: 'HAND_1', trigger: 'POINT', key: 'CURSOR_MOVE', action: 'CURSOR_MOVE', enabled: true },
      { id: 'dc-lclick', handScope: 'HAND_1', trigger: 'PINCH', key: 'MOUSE_LEFT', action: 'MOUSE_LEFT', enabled: true },
      { id: 'dc-rclick', handScope: 'FACE', trigger: 'WINK_RIGHT', key: 'MOUSE_RIGHT', action: 'MOUSE_RIGHT', enabled: true },
      { id: 'dc-scroll-up', handScope: 'FACE', trigger: 'BROW_RAISE', key: 'SCROLL_UP', action: 'SCROLL_UP', enabled: true },
      { id: 'dc-scroll-dn', handScope: 'FACE', trigger: 'MOUTH_OPEN', key: 'SCROLL_DOWN', action: 'SCROLL_DOWN', enabled: true },
      { id: 'dc-next', handScope: 'ANY', trigger: 'SWIPE_RIGHT', key: 'ArrowRight', action: 'CUSTOM', enabled: true },
      { id: 'dc-prev', handScope: 'ANY', trigger: 'SWIPE_LEFT', key: 'ArrowLeft', action: 'CUSTOM', enabled: true },
    ],
  },
  {
    id: 'racing_sim',
    name: 'Racing & Driving',
    gamesHint: 'Forza · NFS · GTA · F1 · Asphalt',
    handMode: 2,
    summary: '2-Hand virtual wheel steers A/D · Open Palm triggers instant STOP · Thumbs Up / Fist / Brow Raise control Gas, Drift & Nitro.',
    bindings: [
      { id: 'rc-stop', handScope: 'ANY', trigger: 'OPEN_PALM', key: 'NONE', action: 'STOP', enabled: true },
      { id: 'rc-steer-l', handScope: 'DUAL', trigger: 'WHEEL_TILT', key: 'KeyA', action: 'STEER', enabled: true },
      { id: 'rc-steer-r', handScope: 'DUAL', trigger: 'WHEEL_TILT', key: 'KeyD', action: 'STEER', enabled: true },
      { id: 'rc-gas', handScope: 'ANY', trigger: 'THUMBS_UP', key: 'KeyW', action: 'GAS', enabled: true },
      { id: 'rc-gas-push', handScope: 'ANY', trigger: 'PUSH_FORWARD', key: 'KeyW', action: 'GAS', enabled: true },
      { id: 'rc-brake', handScope: 'ANY', trigger: 'FIST', key: 'KeyS', action: 'BRAKE', enabled: true },
      { id: 'rc-drift', handScope: 'HAND_1', trigger: 'PINCH', key: 'Space', action: 'BRAKE', enabled: true },
      { id: 'rc-nitro', handScope: 'FACE', trigger: 'BROW_RAISE', key: 'ShiftLeft', action: 'NITRO', enabled: true },
      { id: 'rc-nitro-sw', handScope: 'ANY', trigger: 'SWIPE_RIGHT', key: 'ShiftLeft', action: 'NITRO', enabled: true },
    ],
  },
  {
    id: 'fps_shooter',
    name: 'FPS & Tactical Shooter',
    gamesHint: 'Valorant · CS2 · Apex · Overwatch',
    handMode: 2,
    summary: 'Hand aims cursor · Pinch fires Left Click · Fist aims/ADS Right Click · Open Palm instantly STOPS all input.',
    bindings: [
      { id: 'fps-stop', handScope: 'ANY', trigger: 'OPEN_PALM', key: 'NONE', action: 'STOP', enabled: true },
      { id: 'fps-aim', handScope: 'HAND_1', trigger: 'POINT', key: 'CURSOR_MOVE', action: 'CURSOR_MOVE', enabled: true },
      { id: 'fps-fire', handScope: 'HAND_1', trigger: 'PINCH', key: 'MOUSE_LEFT', action: 'FIRE', enabled: true },
      { id: 'fps-ads', handScope: 'HAND_2', trigger: 'FIST', key: 'MOUSE_RIGHT', action: 'SHIELD', enabled: true },
      { id: 'fps-fwd', handScope: 'HAND_2', trigger: 'THUMBS_UP', key: 'KeyW', action: 'GAS', enabled: true },
      { id: 'fps-left', handScope: 'ANY', trigger: 'SWIPE_LEFT', key: 'KeyA', action: 'STEER', enabled: true },
      { id: 'fps-right', handScope: 'ANY', trigger: 'SWIPE_RIGHT', key: 'KeyD', action: 'STEER', enabled: true },
      { id: 'fps-jump', handScope: 'FACE', trigger: 'BROW_RAISE', key: 'Space', action: 'JUMP', enabled: true },
      { id: 'fps-reload', handScope: 'FACE', trigger: 'MOUTH_OPEN', key: 'KeyR', action: 'CUSTOM', enabled: true },
    ],
  },
  {
    id: 'platformer_action',
    name: 'Action & Platformer',
    gamesHint: 'Hollow Knight · Celeste · Mario · Hades',
    handMode: 2,
    summary: 'Wheel tilt moves Left/Right · Pinch jumps · Point attacks · Fist dashes · Open Palm triggers instant STOP.',
    bindings: [
      { id: 'pl-stop', handScope: 'ANY', trigger: 'OPEN_PALM', key: 'NONE', action: 'STOP', enabled: true },
      { id: 'pl-left', handScope: 'DUAL', trigger: 'WHEEL_TILT', key: 'ArrowLeft', action: 'STEER', enabled: true },
      { id: 'pl-right', handScope: 'DUAL', trigger: 'WHEEL_TILT', key: 'ArrowRight', action: 'STEER', enabled: true },
      { id: 'pl-jump', handScope: 'ANY', trigger: 'PINCH', key: 'Space', action: 'JUMP', enabled: true },
      { id: 'pl-attack', handScope: 'ANY', trigger: 'POINT', key: 'KeyZ', action: 'ATTACK', enabled: true },
      { id: 'pl-dash', handScope: 'ANY', trigger: 'FIST', key: 'ShiftLeft', action: 'NITRO', enabled: true },
      { id: 'pl-special', handScope: 'FACE', trigger: 'BROW_RAISE', key: 'KeyX', action: 'FIRE', enabled: true },
    ],
  },
  {
    id: 'fighting_brawler',
    name: 'Fighting & Brawler',
    gamesHint: 'Tekken · Street Fighter · Mortal Kombat',
    handMode: 2,
    summary: 'Fast swipe combos & punches with zero delay · Open Palm STOPS / holds neutral guard · Head Nod parries.',
    bindings: [
      { id: 'fg-stop', handScope: 'ANY', trigger: 'OPEN_PALM', key: 'NONE', action: 'STOP', enabled: true },
      { id: 'fg-light', handScope: 'HAND_1', trigger: 'SWIPE_RIGHT', key: 'KeyJ', action: 'ATTACK', enabled: true },
      { id: 'fg-kick', handScope: 'HAND_2', trigger: 'SWIPE_LEFT', key: 'KeyK', action: 'ATTACK', enabled: true },
      { id: 'fg-heavy', handScope: 'ANY', trigger: 'FIST', key: 'KeyL', action: 'FIRE', enabled: true },
      { id: 'fg-grab', handScope: 'ANY', trigger: 'PINCH', key: 'KeyU', action: 'CUSTOM', enabled: true },
      { id: 'fg-parry', handScope: 'FACE', trigger: 'HEAD_NOD', key: 'Space', action: 'SHIELD', enabled: true },
      { id: 'fg-special', handScope: 'FACE', trigger: 'MOUTH_OPEN', key: 'KeyI', action: 'NITRO', enabled: true },
    ],
  },
];

export function getPresetTemplate(id: GamePresetId): GamePresetTemplate {
  return GAME_PRESETS.find((p) => p.id === id) ?? GAME_PRESETS[0];
}

export function createDefaultState(): StorageState {
  const now = new Date().toISOString();
  const cursorPreset = GAME_PRESETS[0];
  const racingPreset = GAME_PRESETS[1];
  const fpsPreset = GAME_PRESETS[2];

  const profiles: ControllerProfile[] = [
    {
      id: 'profile-desktop-cursor',
      name: cursorPreset.name,
      gamePreset: cursorPreset.id,
      handMode: cursorPreset.handMode,
      palmStopDefault: true,
      sensitivity: { preset: 'balanced', ...SENSITIVITY_PRESETS.balanced },
      bindings: cursorPreset.bindings.map((b) => ({ ...b })),
      updatedAt: now,
    },
    {
      id: 'profile-racing-sim',
      name: racingPreset.name,
      gamePreset: racingPreset.id,
      handMode: racingPreset.handMode,
      palmStopDefault: true,
      sensitivity: { preset: 'balanced', ...SENSITIVITY_PRESETS.balanced },
      bindings: racingPreset.bindings.map((b) => ({ ...b })),
      updatedAt: now,
    },
    {
      id: 'profile-fps-shooter',
      name: fpsPreset.name,
      gamePreset: fpsPreset.id,
      handMode: fpsPreset.handMode,
      palmStopDefault: true,
      sensitivity: { preset: 'snappy', ...SENSITIVITY_PRESETS.snappy },
      bindings: fpsPreset.bindings.map((b) => ({ ...b })),
      updatedAt: now,
    },
  ];

  return {
    activeProfileId: profiles[0].id,
    profiles,
    savedClips: [],
  };
}

let memoryFallbackState: StorageState | null = null;
let storageRestricted = false;

export function isStorageRestricted(): boolean {
  return storageRestricted;
}

export function loadStorageState(): StorageState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const def = createDefaultState();
      saveStorageState(def);
      return def;
    }
    const parsed = JSON.parse(raw) as Partial<StorageState>;
    const def = createDefaultState();
    const profiles =
      Array.isArray(parsed.profiles) && parsed.profiles.length > 0
        ? parsed.profiles.map((p) => ({
            ...p,
            gamePreset: p.gamePreset ?? 'custom',
            palmStopDefault: p.palmStopDefault !== false,
            sensitivity: {
              ...SENSITIVITY_PRESETS.balanced,
              ...p.sensitivity,
              faceExpressionThreshold:
                typeof p.sensitivity?.faceExpressionThreshold === 'number'
                  ? p.sensitivity.faceExpressionThreshold
                  : 0.42,
              cursorGain:
                typeof p.sensitivity?.cursorGain === 'number'
                  ? p.sensitivity.cursorGain
                  : 1.45,
            },
          }))
        : def.profiles;
    const activeProfileId =
      parsed.activeProfileId && profiles.some((p) => p.id === parsed.activeProfileId)
        ? parsed.activeProfileId
        : profiles[0].id;
    const savedClips: SavedTelemetryClip[] = Array.isArray(parsed.savedClips)
      ? parsed.savedClips.slice(0, 40)
      : [];
    storageRestricted = false;
    return { activeProfileId, profiles, savedClips };
  } catch {
    storageRestricted = true;
    if (!memoryFallbackState) {
      memoryFallbackState = createDefaultState();
    }
    return memoryFallbackState;
  }
}

export function saveStorageState(state: StorageState): boolean {
  memoryFallbackState = state;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    storageRestricted = false;
    return true;
  } catch {
    storageRestricted = true;
    return false;
  }
}

export function validateProfileJson(raw: string): { ok: true; profile: ControllerProfile } | { ok: false; error: string } {
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') {
      return { ok: false, error: 'JSON root must be an object.' };
    }
    const mode = data.handMode === 1 || data.handMode === 2 ? data.handMode : 2;
    const s = data.sensitivity ?? {};
    const sensitivity: SensitivityConfig = {
      preset: ['smooth', 'balanced', 'snappy', 'custom'].includes(s.preset) ? s.preset : 'custom',
      emaAlpha: clampNum(Number(s.emaAlpha), 0.15, 0.85, 0.48),
      pinchThreshold: clampNum(Number(s.pinchThreshold), 0.18, 0.55, 0.31),
      steeringDeadzone: clampNum(Number(s.steeringDeadzone), 2, 20, 5.5),
      swipeVelocityThreshold: clampNum(Number(s.swipeVelocityThreshold), 0.6, 2.6, 1.2),
      debounceMs: clampNum(Number(s.debounceMs), 80, 650, 210),
      faceExpressionThreshold: clampNum(Number(s.faceExpressionThreshold), 0.25, 0.8, 0.42),
      cursorGain: clampNum(Number(s.cursorGain), 0.8, 2.2, 1.45),
    };
    const bindings: BindingRule[] = Array.isArray(data.bindings)
      ? data.bindings
          .filter((b: unknown) => b && typeof b === 'object')
          .map((b: Record<string, unknown>, idx: number) => ({
            id: typeof b.id === 'string' && b.id ? b.id : `imp-${Date.now()}-${idx}`,
            handScope: (['ANY', 'HAND_1', 'HAND_2', 'DUAL', 'FACE', 'BODY'].includes(String(b.handScope))
              ? String(b.handScope)
              : 'ANY') as BindingRule['handScope'],
            trigger: String(b.trigger || 'OPEN_PALM') as BindingRule['trigger'],
            key: String(b.key || 'NONE'),
            action: String(b.action || 'STOP') as BindingRule['action'],
            enabled: b.enabled !== false,
          }))
      : GAME_PRESETS[0].bindings.map((b) => ({ ...b }));

    const profile: ControllerProfile = {
      id: `profile-${Date.now()}`,
      name: typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 48) : 'Imported Profile',
      gamePreset: 'custom',
      handMode: mode,
      palmStopDefault: data.palmStopDefault !== false,
      sensitivity,
      bindings,
      updatedAt: new Date().toISOString(),
    };
    return { ok: true, profile };
  } catch {
    return { ok: false, error: 'Malformed JSON syntax.' };
  }
}

function clampNum(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}
