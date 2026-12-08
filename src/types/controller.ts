export type HandPose =
  | 'NONE'
  | 'OPEN_PALM'
  | 'PINCH'
  | 'FIST'
  | 'POINT'
  | 'THUMBS_UP'
  | 'THUMB_DOWN'
  | 'VICTORY'
  | 'I_LOVE_YOU';

export type DynamicGesture =
  | 'NONE'
  | 'SWIPE_LEFT'
  | 'SWIPE_RIGHT'
  | 'WHEEL_TILT'
  | 'PULL_BACK'
  | 'PUSH_FORWARD';

export type FaceExpression =
  | 'NONE'
  | 'NEUTRAL'
  | 'SMILE'
  | 'SURPRISED'
  | 'ANGRY_FROWN'
  | 'MOUTH_OPEN'
  | 'BROW_RAISE'
  | 'WINK_LEFT'
  | 'WINK_RIGHT'
  | 'BLINK_BOTH'
  | 'CHEEK_PUFF'
  | 'PUCKER';

export type HeadGesture =
  | 'NONE'
  | 'HEAD_TILT_LEFT'
  | 'HEAD_TILT_RIGHT'
  | 'HEAD_NOD'
  | 'HEAD_SHAKE';

export type EyeGazeDirection =
  | 'CENTER'
  | 'LOOK_LEFT'
  | 'LOOK_RIGHT'
  | 'LOOK_UP'
  | 'LOOK_DOWN';

export type BodyStance = 'NEUTRAL' | 'HANDS_UP' | 'CROUCH';
export type BodyLean = 'CENTER' | 'LEAN_LEFT' | 'LEAN_RIGHT';
export type BackgroundMode = 'none' | 'blur' | 'obsidian';

export type GestureTrigger =
  | 'OPEN_PALM'
  | 'PINCH'
  | 'FIST'
  | 'POINT'
  | 'THUMBS_UP'
  | 'THUMB_DOWN'
  | 'VICTORY'
  | 'I_LOVE_YOU'
  | 'WHEEL_TILT'
  | 'SWIPE_LEFT'
  | 'SWIPE_RIGHT'
  | 'PULL_BACK'
  | 'PUSH_FORWARD'
  | 'SMILE'
  | 'SURPRISED'
  | 'ANGRY_FROWN'
  | 'MOUTH_OPEN'
  | 'BROW_RAISE'
  | 'WINK_LEFT'
  | 'WINK_RIGHT'
  | 'BLINK_BOTH'
  | 'CHEEK_PUFF'
  | 'PUCKER'
  | 'HEAD_TILT_LEFT'
  | 'HEAD_TILT_RIGHT'
  | 'HEAD_NOD'
  | 'HEAD_SHAKE'
  | 'BODY_LEAN_LEFT'
  | 'BODY_LEAN_RIGHT'
  | 'HANDS_UP'
  | 'CROUCH';

// Supports any standard DOM KeyboardEvent.code plus virtual mouse/system bindings
export type KeyCode = string;

export type ActionName =
  | 'STOP'
  | 'CURSOR_MOVE'
  | 'MOUSE_LEFT'
  | 'MOUSE_RIGHT'
  | 'SCROLL_UP'
  | 'SCROLL_DOWN'
  | 'STEER'
  | 'GAS'
  | 'BRAKE'
  | 'NITRO'
  | 'FIRE'
  | 'SHIELD'
  | 'JUMP'
  | 'ATTACK'
  | 'CUSTOM';

export type HandScope = 'ANY' | 'HAND_1' | 'HAND_2' | 'DUAL' | 'FACE' | 'BODY';

export type SensitivityPreset = 'smooth' | 'balanced' | 'snappy' | 'custom';

export type GamePresetId =
  | 'desktop_cursor'
  | 'racing_sim'
  | 'fps_shooter'
  | 'platformer_action'
  | 'fighting_brawler'
  | 'custom';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface FingerStates {
  thumb: boolean;
  index: boolean;
  middle: boolean;
  ring: boolean;
  pinky: boolean;
}

export interface TrackedHand {
  id: 1 | 2;
  handedness: 'Left' | 'Right';
  landmarks: Vec3[];
  smoothed: Vec3[];
  center: { x: number; y: number };
  indexTip: { x: number; y: number };
  velocity: { dx: number; dy: number; dz: number; speed: number };
  pinchDist: number;
  palmScale: number;
  fingers: FingerStates;
  pose: HandPose;
  neuralGesture: string;
  neuralConfidence: number;
  dynamic: DynamicGesture;
  rollAngle: number;
}

export interface FaceBlendshapeScores {
  smile: number;
  jawOpen: number;
  browRaise: number;
  browFurrow: number;
  eyeBlinkLeft: number;
  eyeBlinkRight: number;
  mouthFrown: number;
  mouthPucker: number;
  cheekPuff: number;
  gazeX: number;
  gazeY: number;
}

export interface HeadPoseAngles {
  yaw: number;
  pitch: number;
  roll: number;
}

export interface TrackedFace {
  detected: boolean;
  landmarks: Vec3[];
  expression: FaceExpression;
  activeExpressions: FaceExpression[];
  headGesture: HeadGesture;
  headPose: HeadPoseAngles;
  gaze: EyeGazeDirection;
  scores: FaceBlendshapeScores;
  blinkCount: number;
}

export interface TrackedPose {
  detected: boolean;
  landmarks: Vec3[];
  shoulderTiltDeg: number;
  lean: BodyLean;
  stance: BodyStance;
  torsoY: number;
}

export interface DetectedObject {
  label: string;
  score: number;
  box: { x: number; y: number; w: number; h: number };
}

export interface TaskBenchmarks {
  handsMs: number;
  faceMs: number;
  poseMs: number;
  objectsMs: number;
  segmentMs: number;
  totalMs: number;
  delegate: 'GPU' | 'CPU';
}

export interface CursorTelemetry {
  x: number; // 0..1 screen normalized
  y: number; // 0..1 screen normalized
  active: boolean;
  clicking: boolean;
  rightClicking: boolean;
  frozen: boolean;
}

export interface ControllerTelemetry {
  hands: TrackedHand[];
  handCount: number;
  face: TrackedFace | null;
  pose: TrackedPose | null;
  objects: DetectedObject[];
  benchmarks: TaskBenchmarks;
  cursor: CursorTelemetry;
  stoppedByPalm: boolean;
  fps: number;
  steeringAngle: number;
  steeringNormalized: number;
  throttle: number;
  brake: number;
  nitro: boolean;
  fire: boolean;
  shield: boolean;
  activeKeys: KeyCode[];
  activeActions: ActionName[];
  activeGestureLabel: string;
  mode: 1 | 2;
  calibratedOffset: number;
  inputSource: 'CAMERA' | 'IDLE';
  timestamp: number;
}

export interface BindingRule {
  id: string;
  handScope: HandScope;
  trigger: GestureTrigger;
  key: KeyCode;
  action: ActionName;
  enabled: boolean;
}

export interface SensitivityConfig {
  preset: SensitivityPreset;
  emaAlpha: number;
  pinchThreshold: number;
  steeringDeadzone: number;
  swipeVelocityThreshold: number;
  debounceMs: number;
  faceExpressionThreshold: number;
  cursorGain: number; // 0.8 - 2.2
}

export interface TelemetrySample {
  t: number;
  steer: number;
  throttle: number;
  brake: number;
  gesture: string;
  expression?: string;
  headYaw?: number;
}

export interface SavedTelemetryClip {
  id: string;
  timestamp: string;
  label: string;
  durationSec: number;
  handMode: 1 | 2;
  avgSteeringDeg: number;
  peakSteeringDeg: number;
  blinkCount?: number;
  gestureCounts: Record<string, number>;
  telemetrySamples: TelemetrySample[];
}

export interface ControllerProfile {
  id: string;
  name: string;
  gamePreset: GamePresetId;
  handMode: 1 | 2;
  palmStopDefault: boolean;
  sensitivity: SensitivityConfig;
  bindings: BindingRule[];
  updatedAt: string;
}

export interface StorageState {
  activeProfileId: string;
  profiles: ControllerProfile[];
  savedClips: SavedTelemetryClip[];
}

export interface GamePresetTemplate {
  id: Exclude<GamePresetId, 'custom'>;
  name: string;
  gamesHint: string;
  handMode: 1 | 2;
  summary: string;
  bindings: BindingRule[];
}
