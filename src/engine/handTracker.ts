import {
  FaceLandmarker,
  FilesetResolver,
  GestureRecognizer,
  HandLandmarker,
  ImageSegmenter,
  ObjectDetector,
  PoseLandmarker,
} from '@mediapipe/tasks-vision';
import type {
  ActionName,
  BackgroundMode,
  BindingRule,
  BodyLean,
  BodyStance,
  ControllerTelemetry,
  CursorTelemetry,
  DetectedObject,
  DynamicGesture,
  EyeGazeDirection,
  FaceBlendshapeScores,
  FaceExpression,
  FingerStates,
  HandPose,
  HeadGesture,
  HeadPoseAngles,
  KeyCode,
  SensitivityConfig,
  TaskBenchmarks,
  TrackedFace,
  TrackedHand,
  TrackedPose,
  Vec3,
} from '../types/controller';

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
const GESTURE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const OBJECT_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite';
const SEGMENT_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

const POSE_CONNECTIONS: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
];

export const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/**
 * Velocity-Adaptive One-Euro Filter (Casiez et al.):
 * Ultra-smooth when steady, zero lag during fast movements.
 */
class OneEuroScalar {
  private prevX: number | null = null;
  private prevDx = 0;

  public reset() {
    this.prevX = null;
    this.prevDx = 0;
  }

  public filter(x: number, dtSec: number, minCutoff: number, beta: number, dCutoff = 1.0): number {
    if (this.prevX === null || dtSec <= 0) {
      this.prevX = x;
      this.prevDx = 0;
      return x;
    }
    const alphaD = smoothingAlpha(dtSec, dCutoff);
    const dx = (x - this.prevX) / dtSec;
    const edx = alphaD * dx + (1 - alphaD) * this.prevDx;
    this.prevDx = edx;

    const cutoff = minCutoff + beta * Math.abs(edx);
    const alpha = smoothingAlpha(dtSec, cutoff);
    const filtered = alpha * x + (1 - alpha) * this.prevX;
    this.prevX = filtered;
    return filtered;
  }
}

function smoothingAlpha(dtSec: number, cutoffHz: number): number {
  const tau = 1 / (2 * Math.PI * Math.max(0.05, cutoffHz));
  return 1 / (1 + tau / Math.max(0.001, dtSec));
}

class LandmarkOneEuroBank {
  private xs: OneEuroScalar[] = [];
  private ys: OneEuroScalar[] = [];
  private zs: OneEuroScalar[] = [];

  public reset() {
    this.xs = [];
    this.ys = [];
    this.zs = [];
  }

  public filterAll(pts: Vec3[], dtSec: number, minCutoff: number, beta: number): Vec3[] {
    if (this.xs.length !== pts.length) {
      this.xs = pts.map(() => new OneEuroScalar());
      this.ys = pts.map(() => new OneEuroScalar());
      this.zs = pts.map(() => new OneEuroScalar());
    }
    const out: Vec3[] = new Array(pts.length);
    for (let i = 0; i < pts.length; i++) {
      out[i] = {
        x: this.xs[i].filter(pts[i].x, dtSec, minCutoff, beta),
        y: this.ys[i].filter(pts[i].y, dtSec, minCutoff, beta),
        z: this.zs[i].filter(pts[i].z, dtSec, minCutoff, beta),
      };
    }
    return out;
  }
}

interface PerHandFilter {
  bank: LandmarkOneEuroBank;
  prevCenter: { x: number; y: number } | null;
  prevScale: number | null;
  prevTimestamp: number;
  lastDynamic: DynamicGesture;
  lastDynamicTime: number;
  isPinching: boolean;
}

interface FaceFilterState {
  bank: LandmarkOneEuroBank;
  scores: FaceBlendshapeScores;
  headPose: HeadPoseAngles;
  prevPose: HeadPoseAngles | null;
  prevTime: number;
  lastHeadGesture: HeadGesture;
  lastHeadGestureTime: number;
  wasBlinking: boolean;
  blinkCount: number;
}

function dist2D(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function emptyBlendshapes(): FaceBlendshapeScores {
  return {
    smile: 0,
    jawOpen: 0,
    browRaise: 0,
    browFurrow: 0,
    eyeBlinkLeft: 0,
    eyeBlinkRight: 0,
    mouthFrown: 0,
    mouthPucker: 0,
    cheekPuff: 0,
    gazeX: 0,
    gazeY: 0,
  };
}

const MEDIAPIPE_INFO_PATTERNS = [
  /^INFO:\s*Created TensorFlow Lite/i,
  /^INFO:\s*Replacing\b/i,
  /XNNPACK delegate for CPU/i,
  /Feedback manager requires a model with a single signature inference/i,
  /gl_context(_webgl)?\.cc/i,
  /OpenGL error checking is disabled/i,
];

let mediaPipeLogFilterInstalled = false;

function installMediaPipeLogFilter() {
  if (mediaPipeLogFilterInstalled || typeof console === 'undefined') return;
  mediaPipeLogFilterInstalled = true;
  const originalError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const first = args[0];
    if (typeof first === 'string' && MEDIAPIPE_INFO_PATTERNS.some((re) => re.test(first))) {
      return;
    }
    originalError(...args);
  };
}

type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;

export class PrecisionHandTracker {
  private visionFileset: VisionFileset | null = null;
  private gestureRecognizer: GestureRecognizer | null = null;
  private handLandmarker: HandLandmarker | null = null;
  private faceLandmarker: FaceLandmarker | null = null;
  private poseLandmarker: PoseLandmarker | null = null;
  private objectDetector: ObjectDetector | null = null;
  private imageSegmenter: ImageSegmenter | null = null;
  private initPromise: Promise<void> | null = null;
  private poseInitPromise: Promise<void> | null = null;
  private objectInitPromise: Promise<void> | null = null;
  private segmentInitPromise: Promise<void> | null = null;
  private activeDelegate: 'GPU' | 'CPU' = 'GPU';

  private filters: [PerHandFilter, PerHandFilter] = [
    this.createEmptyFilter(),
    this.createEmptyFilter(),
  ];
  private faceFilter: FaceFilterState = this.createEmptyFaceFilter();
  private poseBank = new LandmarkOneEuroBank();
  private poseBaselineY: number | null = null;
  private cursorFilterX = new OneEuroScalar();
  private cursorFilterY = new OneEuroScalar();
  private lastCursorPos = { x: 0.5, y: 0.5 };
  private steerFilter = new OneEuroScalar();
  private lastVideoTime = -1;
  private lastInferTs = 0;
  private lastObjectTs = 0;
  private lastSegmentTs = 0;
  private cachedObjects: DetectedObject[] = [];
  private maskCanvas: HTMLCanvasElement | null = null;
  private maskImageData: ImageData | null = null;
  private fpsSamples: number[] = [];
  private lastFrameTs = 0;

  private createEmptyFilter(): PerHandFilter {
    return {
      bank: new LandmarkOneEuroBank(),
      prevCenter: null,
      prevScale: null,
      prevTimestamp: 0,
      lastDynamic: 'NONE',
      lastDynamicTime: 0,
      isPinching: false,
    };
  }

  private createEmptyFaceFilter(): FaceFilterState {
    return {
      bank: new LandmarkOneEuroBank(),
      scores: emptyBlendshapes(),
      headPose: { yaw: 0, pitch: 0, roll: 0 },
      prevPose: null,
      prevTime: 0,
      lastHeadGesture: 'NONE',
      lastHeadGestureTime: 0,
      wasBlinking: false,
      blinkCount: 0,
    };
  }

  public async initialize(): Promise<void> {
    if ((this.gestureRecognizer || this.handLandmarker) && this.faceLandmarker) return;
    if (this.initPromise) return this.initPromise;

    installMediaPipeLogFilter();

    this.initPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(WASM_URL);
        this.visionFileset = vision;

        const createGesture = async (delegate: 'GPU' | 'CPU') =>
          GestureRecognizer.createFromOptions(vision, {
            baseOptions: { modelAssetPath: GESTURE_MODEL_URL, delegate },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
          });

        const createHandFallback = async (delegate: 'GPU' | 'CPU') =>
          HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
          });

        const createFace = async (delegate: 'GPU' | 'CPU') =>
          FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
            minFaceDetectionConfidence: 0.55,
            minFacePresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
          });

        let usedCpu = false;
        const [gestureOrHand, faceResult] = await Promise.all([
          createGesture('GPU')
            .then((g) => ({ gesture: g, hand: null as HandLandmarker | null }))
            .catch(async () => {
              usedCpu = true;
              try {
                const g = await createGesture('CPU');
                return { gesture: g, hand: null as HandLandmarker | null };
              } catch {
                const h = await createHandFallback('CPU');
                return { gesture: null as GestureRecognizer | null, hand: h };
              }
            }),
          createFace('GPU').catch(() => {
            usedCpu = true;
            return createFace('CPU');
          }),
        ]);

        this.activeDelegate = usedCpu ? 'CPU' : 'GPU';
        this.gestureRecognizer = gestureOrHand.gesture;
        this.handLandmarker = gestureOrHand.hand;
        this.faceLandmarker = faceResult;
      } catch (err) {
        this.initPromise = null;
        throw err;
      }
    })();

    return this.initPromise;
  }

  public async ensurePose(): Promise<void> {
    if (this.poseLandmarker) return;
    if (this.poseInitPromise) return this.poseInitPromise;
    if (!this.visionFileset) await this.initialize();
    const vision = this.visionFileset;
    if (!vision) return;

    this.poseInitPromise = (async () => {
      try {
        const createPose = (delegate: 'GPU' | 'CPU') =>
          PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.55,
            minPosePresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
          });
        this.poseLandmarker = await createPose(this.activeDelegate).catch(() => createPose('CPU'));
      } catch {
        this.poseInitPromise = null;
      }
    })();
    return this.poseInitPromise;
  }

  public async ensureObjects(): Promise<void> {
    if (this.objectDetector) return;
    if (this.objectInitPromise) return this.objectInitPromise;
    if (!this.visionFileset) await this.initialize();
    const vision = this.visionFileset;
    if (!vision) return;

    this.objectInitPromise = (async () => {
      try {
        const createObj = (delegate: 'GPU' | 'CPU') =>
          ObjectDetector.createFromOptions(vision, {
            baseOptions: { modelAssetPath: OBJECT_MODEL_URL, delegate },
            runningMode: 'VIDEO',
            scoreThreshold: 0.42,
            maxResults: 5,
          });
        this.objectDetector = await createObj(this.activeDelegate).catch(() => createObj('CPU'));
      } catch {
        this.objectInitPromise = null;
      }
    })();
    return this.objectInitPromise;
  }

  public async ensureSegmenter(): Promise<void> {
    if (this.imageSegmenter) return;
    if (this.segmentInitPromise) return this.segmentInitPromise;
    if (!this.visionFileset) await this.initialize();
    const vision = this.visionFileset;
    if (!vision) return;

    this.segmentInitPromise = (async () => {
      try {
        const createSeg = (delegate: 'GPU' | 'CPU') =>
          ImageSegmenter.createFromOptions(vision, {
            baseOptions: { modelAssetPath: SEGMENT_MODEL_URL, delegate },
            runningMode: 'VIDEO',
            outputConfidenceMasks: true,
            outputCategoryMask: false,
          });
        this.imageSegmenter = await createSeg(this.activeDelegate).catch(() => createSeg('CPU'));
      } catch {
        this.segmentInitPromise = null;
      }
    })();
    return this.segmentInitPromise;
  }

  public getMaskCanvas(): HTMLCanvasElement | null {
    return this.maskCanvas;
  }

  public resetFilters() {
    this.filters = [this.createEmptyFilter(), this.createEmptyFilter()];
    this.faceFilter = this.createEmptyFaceFilter();
    this.poseBank.reset();
    this.poseBaselineY = null;
    this.cachedObjects = [];
    this.cursorFilterX.reset();
    this.cursorFilterY.reset();
    this.steerFilter.reset();
    this.lastVideoTime = -1;
  }

  public resetBlinkCount() {
    this.faceFilter.blinkCount = 0;
  }

  public detectFrame(
    video: HTMLVideoElement,
    nowMs: number,
    options: {
      handMode: 1 | 2;
      enableHands: boolean;
      enableFace: boolean;
      enablePose?: boolean;
      enableObjects?: boolean;
      backgroundMode?: BackgroundMode;
      palmStopDefault: boolean;
      mirror: boolean;
      sensitivity: SensitivityConfig;
      bindings: BindingRule[];
      calibratedOffset: number;
    }
  ): ControllerTelemetry | null {
    if (
      (!this.gestureRecognizer && !this.handLandmarker && !this.faceLandmarker) ||
      video.readyState < 2 ||
      video.videoWidth === 0
    ) {
      return null;
    }

    if (video.currentTime === this.lastVideoTime) {
      return null;
    }
    this.lastVideoTime = video.currentTime;

    const inferTs = Math.max(Math.floor(nowMs), this.lastInferTs + 1);
    this.lastInferTs = inferTs;

    const dtFrameMs = this.lastFrameTs > 0 ? clamp(nowMs - this.lastFrameTs, 4, 80) : 16.67;
    const dtSec = dtFrameMs / 1000;
    this.lastFrameTs = nowMs;
    this.fpsSamples.push(1000 / dtFrameMs);
    if (this.fpsSamples.length > 16) this.fpsSamples.shift();
    const fps = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;

    const minCutoff = 0.8 + options.sensitivity.emaAlpha * 4.2;
    const speedBeta = 0.35 + options.sensitivity.emaAlpha * 1.1;

    const tStartTotal = performance.now();
    let handsMs = 0;
    let faceMs = 0;
    let poseMs = 0;
    let objectsMs = 0;
    let segmentMs = 0;

    // 1. Neural GestureRecognizer + 21-Point Dual-Hand Tracking
    let trackedHands: TrackedHand[] = [];
    if (options.enableHands && (this.gestureRecognizer || this.handLandmarker)) {
      const t0 = performance.now();
      let rawHands: { x: number; y: number; z: number }[][] = [];
      let handednessList: { categoryName: string }[][] = [];
      let neuralGesturesList: { categoryName: string; score: number }[][] = [];

      if (this.gestureRecognizer) {
        const res = this.gestureRecognizer.recognizeForVideo(video, inferTs);
        rawHands = res.landmarks ?? [];
        handednessList = res.handedness ?? [];
        neuralGesturesList = res.gestures ?? [];
      } else if (this.handLandmarker) {
        const res = this.handLandmarker.detectForVideo(video, inferTs);
        rawHands = res.landmarks ?? [];
        handednessList = res.handednesses ?? [];
      }
      handsMs = performance.now() - t0;

      const maxHands = options.handMode;

      const normalizedCandidates = rawHands.map((lms, idx) => {
        const mapped: Vec3[] = lms.map((pt) => ({
          x: options.mirror ? 1 - pt.x : pt.x,
          y: pt.y,
          z: pt.z,
        }));
        const cx = (mapped[0].x + mapped[9].x) * 0.5;
        const rawLabel = handednessList[idx]?.[0]?.categoryName;
        const handedness: 'Left' | 'Right' =
          rawLabel === 'Left' || rawLabel === 'Right'
            ? options.mirror
              ? rawLabel === 'Left'
                ? 'Right'
                : 'Left'
              : rawLabel
            : cx < 0.5
              ? 'Left'
              : 'Right';
        const topNeural = neuralGesturesList[idx]?.[0];
        return {
          mapped,
          cx,
          handedness,
          neuralGesture: topNeural?.categoryName ?? 'None',
          neuralConfidence: topNeural?.score ?? 0,
        };
      });

      normalizedCandidates.sort((a, b) => a.cx - b.cx);
      const selected = normalizedCandidates.slice(0, maxHands);

      trackedHands = selected.map((item, idx) => {
        const slot = idx as 0 | 1;
        const handId = (idx + 1) as 1 | 2;
        return this.processHand(
          item.mapped,
          item.handedness,
          handId,
          this.filters[slot],
          nowMs,
          dtSec,
          minCutoff,
          speedBeta,
          options.sensitivity,
          item.neuralGesture,
          item.neuralConfidence
        );
      });

      if (selected.length < 2) {
        this.filters[1].bank.reset();
        this.filters[1].prevCenter = null;
      }
      if (selected.length === 0) {
        this.filters[0].bank.reset();
        this.filters[0].prevCenter = null;
      }
    } else {
      this.filters[0].bank.reset();
      this.filters[1].bank.reset();
    }

    // 2. Face 478-Point Mesh + 52 ARKit Blendshapes + 3D Head Pose
    let trackedFace: TrackedFace | null = null;
    if (options.enableFace && this.faceLandmarker) {
      const t0 = performance.now();
      const faceRes = this.faceLandmarker.detectForVideo(video, inferTs);
      faceMs = performance.now() - t0;

      const rawFace = faceRes.faceLandmarks?.[0];
      if (rawFace && rawFace.length > 0) {
        const mappedFace: Vec3[] = rawFace.map((pt) => ({
          x: options.mirror ? 1 - pt.x : pt.x,
          y: pt.y,
          z: pt.z,
        }));
        const smoothedFace = this.faceFilter.bank.filterAll(
          mappedFace,
          dtSec,
          minCutoff * 0.9,
          speedBeta * 0.85
        );
        const categories = faceRes.faceBlendshapes?.[0]?.categories ?? [];
        const matrixData = faceRes.facialTransformationMatrixes?.[0]?.data;
        trackedFace = this.processFace(
          smoothedFace,
          categories,
          matrixData,
          options.mirror,
          nowMs,
          options.sensitivity
        );
      } else {
        this.faceFilter.bank.reset();
      }
    } else {
      this.faceFilter.bank.reset();
    }

    // 3. BlazePose 33-Point Full-Body Skeleton (Lazy-loaded on demand)
    let trackedPose: TrackedPose | null = null;
    if (options.enablePose) {
      if (!this.poseLandmarker && !this.poseInitPromise) {
        void this.ensurePose();
      }
      if (this.poseLandmarker) {
        const t0 = performance.now();
        const poseRes = this.poseLandmarker.detectForVideo(video, inferTs);
        poseMs = performance.now() - t0;
        const rawPose = poseRes.landmarks?.[0];
        if (rawPose && rawPose.length >= 25) {
          const mappedPose: Vec3[] = rawPose.map((pt) => ({
            x: options.mirror ? 1 - pt.x : pt.x,
            y: pt.y,
            z: pt.z,
          }));
          const smoothedPose = this.poseBank.filterAll(mappedPose, dtSec, minCutoff * 0.75, speedBeta * 0.7);
          trackedPose = this.processPose(smoothedPose);
        } else {
          this.poseBank.reset();
        }
      }
    } else {
      this.poseBank.reset();
      this.poseBaselineY = null;
    }

    // 4. EfficientDet-Lite0 Object Detection (throttled ~180ms to keep 60fps silky smooth)
    if (options.enableObjects) {
      if (!this.objectDetector && !this.objectInitPromise) {
        void this.ensureObjects();
      }
      if (this.objectDetector && nowMs - this.lastObjectTs >= 180) {
        this.lastObjectTs = nowMs;
        const t0 = performance.now();
        const objRes = this.objectDetector.detectForVideo(video, inferTs);
        objectsMs = performance.now() - t0;
        const vw = Math.max(1, video.videoWidth);
        const vh = Math.max(1, video.videoHeight);
        this.cachedObjects = (objRes.detections ?? [])
          .filter((d) => d.boundingBox && d.categories && d.categories.length > 0)
          .map((d) => {
            const cat = d.categories[0];
            const bb = d.boundingBox!;
            const nx = bb.originX / vw;
            const nw = bb.width / vw;
            return {
              label: cat.categoryName || 'object',
              score: cat.score ?? 0,
              box: {
                x: options.mirror ? clamp(1 - nx - nw, 0, 1) : clamp(nx, 0, 1),
                y: clamp(bb.originY / vh, 0, 1),
                w: clamp(nw, 0, 1),
                h: clamp(bb.height / vh, 0, 1),
              },
            };
          });
      }
    } else {
      this.cachedObjects = [];
    }

    // 5. ImageSegmenter Selfie Segmentation (Studio Blur / Obsidian Cutout)
    if (options.backgroundMode && options.backgroundMode !== 'none') {
      if (!this.imageSegmenter && !this.segmentInitPromise) {
        void this.ensureSegmenter();
      }
      if (this.imageSegmenter && nowMs - this.lastSegmentTs >= 42) {
        this.lastSegmentTs = nowMs;
        const t0 = performance.now();
        this.imageSegmenter.segmentForVideo(video, inferTs, (res) => {
          const confMask = res.confidenceMasks?.[0];
          if (!confMask) return;
          const mw = confMask.width;
          const mh = confMask.height;
          const floats = confMask.getAsFloat32Array();
          if (!this.maskCanvas) {
            this.maskCanvas = document.createElement('canvas');
          }
          if (this.maskCanvas.width !== mw || this.maskCanvas.height !== mh) {
            this.maskCanvas.width = mw;
            this.maskCanvas.height = mh;
            this.maskImageData = null;
          }
          const mctx = this.maskCanvas.getContext('2d');
          if (!mctx) return;
          if (!this.maskImageData) {
            this.maskImageData = mctx.createImageData(mw, mh);
          }
          const data = this.maskImageData.data;
          for (let i = 0; i < floats.length; i++) {
            const prob = floats[i];
            // Soft alpha feathering around edge (0.35 -> 0.72) for clean hair/shoulder cutout
            const alpha = clamp((prob - 0.32) / 0.42, 0, 1);
            const idx = i * 4;
            data[idx] = 255;
            data[idx + 1] = 255;
            data[idx + 2] = 255;
            data[idx + 3] = Math.round(alpha * 255);
          }
          mctx.putImageData(this.maskImageData, 0, 0);
        });
        segmentMs = performance.now() - t0;
      }
    }

    const benchmarks: TaskBenchmarks = {
      handsMs: Number(handsMs.toFixed(1)),
      faceMs: Number(faceMs.toFixed(1)),
      poseMs: Number(poseMs.toFixed(1)),
      objectsMs: Number(objectsMs.toFixed(1)),
      segmentMs: Number(segmentMs.toFixed(1)),
      totalMs: Number((performance.now() - tStartTotal).toFixed(1)),
      delegate: this.activeDelegate,
    };

    return this.buildTelemetry(
      trackedHands,
      trackedFace,
      trackedPose,
      this.cachedObjects,
      benchmarks,
      fps,
      nowMs,
      dtSec,
      minCutoff,
      speedBeta,
      options
    );
  }

  private processPose(landmarks: Vec3[]): TrackedPose {
    const lShoulder = landmarks[11];
    const rShoulder = landmarks[12];
    const lWrist = landmarks[15];
    const rWrist = landmarks[16];

    // Because landmarks may be mirrored, sort left/right horizontally for consistent shoulder tilt sign
    const leftPt = lShoulder.x <= rShoulder.x ? lShoulder : rShoulder;
    const rightPt = lShoulder.x <= rShoulder.x ? rShoulder : lShoulder;

    const shoulderTiltDeg = clamp(
      (Math.atan2(rightPt.y - leftPt.y, Math.max(0.04, rightPt.x - leftPt.x)) * 180) / Math.PI,
      -45,
      45
    );

    const torsoY = (lShoulder.y + rShoulder.y) * 0.5;
    if (this.poseBaselineY === null) {
      this.poseBaselineY = torsoY;
    } else if (Math.abs(torsoY - this.poseBaselineY) < 0.08) {
      this.poseBaselineY = this.poseBaselineY * 0.992 + torsoY * 0.008;
    }

    let lean: BodyLean = 'CENTER';
    if (shoulderTiltDeg < -8) lean = 'LEAN_LEFT';
    else if (shoulderTiltDeg > 8) lean = 'LEAN_RIGHT';

    let stance: BodyStance = 'NEUTRAL';
    if (lWrist && rWrist && lWrist.y < lShoulder.y - 0.08 && rWrist.y < rShoulder.y - 0.08) {
      stance = 'HANDS_UP';
    } else if (this.poseBaselineY !== null && torsoY - this.poseBaselineY > 0.095) {
      stance = 'CROUCH';
    }

    return {
      detected: true,
      landmarks,
      shoulderTiltDeg,
      lean,
      stance,
      torsoY,
    };
  }

  private processFace(
    landmarks: Vec3[],
    categories: { categoryName: string; score: number }[],
    matrixData: number[] | undefined,
    mirror: boolean,
    nowMs: number,
    sensitivity: SensitivityConfig
  ): TrackedFace {
    const map = new Map<string, number>();
    for (const c of categories) {
      map.set(c.categoryName, c.score);
    }
    const g = (name: string) => map.get(name) ?? 0;

    const rawBlinkL = mirror ? g('eyeBlinkRight') : g('eyeBlinkLeft');
    const rawBlinkR = mirror ? g('eyeBlinkLeft') : g('eyeBlinkRight');

    const lookLeft = mirror
      ? (g('eyeLookInLeft') + g('eyeLookOutRight')) * 0.5
      : (g('eyeLookOutLeft') + g('eyeLookInRight')) * 0.5;
    const lookRight = mirror
      ? (g('eyeLookOutLeft') + g('eyeLookInRight')) * 0.5
      : (g('eyeLookInLeft') + g('eyeLookOutRight')) * 0.5;
    const lookUp = (g('eyeLookUpLeft') + g('eyeLookUpRight')) * 0.5;
    const lookDown = (g('eyeLookDownLeft') + g('eyeLookDownRight')) * 0.5;

    const rawScores: FaceBlendshapeScores = {
      smile: (g('mouthSmileLeft') + g('mouthSmileRight')) * 0.5,
      jawOpen: g('jawOpen'),
      browRaise: (g('browInnerUp') + g('browOuterUpLeft') + g('browOuterUpRight')) / 3,
      browFurrow: (g('browDownLeft') + g('browDownRight')) * 0.5,
      eyeBlinkLeft: rawBlinkL,
      eyeBlinkRight: rawBlinkR,
      mouthFrown: (g('mouthFrownLeft') + g('mouthFrownRight')) * 0.5,
      mouthPucker: g('mouthPucker'),
      cheekPuff: g('cheekPuff'),
      gazeX: clamp(lookRight - lookLeft, -1, 1),
      gazeY: clamp(lookDown - lookUp, -1, 1),
    };

    // High-responsiveness fast EMA so face expressions fire without delay
    const a = clamp(sensitivity.emaAlpha * 0.95 + 0.15, 0.35, 0.88);
    const prev = this.faceFilter.scores;
    const s: FaceBlendshapeScores = {
      smile: a * rawScores.smile + (1 - a) * prev.smile,
      jawOpen: a * rawScores.jawOpen + (1 - a) * prev.jawOpen,
      browRaise: a * rawScores.browRaise + (1 - a) * prev.browRaise,
      browFurrow: a * rawScores.browFurrow + (1 - a) * prev.browFurrow,
      eyeBlinkLeft: a * rawScores.eyeBlinkLeft + (1 - a) * prev.eyeBlinkLeft,
      eyeBlinkRight: a * rawScores.eyeBlinkRight + (1 - a) * prev.eyeBlinkRight,
      mouthFrown: a * rawScores.mouthFrown + (1 - a) * prev.mouthFrown,
      mouthPucker: a * rawScores.mouthPucker + (1 - a) * prev.mouthPucker,
      cheekPuff: a * rawScores.cheekPuff + (1 - a) * prev.cheekPuff,
      gazeX: a * rawScores.gazeX + (1 - a) * prev.gazeX,
      gazeY: a * rawScores.gazeY + (1 - a) * prev.gazeY,
    };
    this.faceFilter.scores = s;

    let rawYaw = 0;
    let rawPitch = 0;
    let rawRoll = 0;
    if (matrixData && matrixData.length >= 16) {
      const r00 = matrixData[0];
      const r10 = matrixData[4];
      const r20 = matrixData[8];
      const r21 = matrixData[9];
      const r22 = matrixData[10];
      const sy = Math.hypot(r00, r10);
      const pitchRad = Math.atan2(r21, r22);
      const yawRad = Math.atan2(-r20, sy);
      const rollRad = Math.atan2(r10, r00);
      const sign = mirror ? -1 : 1;
      rawYaw = clamp(((yawRad * 180) / Math.PI) * sign, -60, 60);
      rawPitch = clamp((pitchRad * 180) / Math.PI, -45, 45);
      rawRoll = clamp(((rollRad * 180) / Math.PI) * sign, -45, 45);
    } else if (landmarks.length > 263) {
      const leftEye = landmarks[33];
      const rightEye = landmarks[263];
      const nose = landmarks[1];
      const midX = (leftEye.x + rightEye.x) * 0.5;
      const midY = (leftEye.y + rightEye.y) * 0.5;
      const eyeDist = Math.max(0.05, Math.abs(rightEye.x - leftEye.x));
      rawRoll = clamp((Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x) * 180) / Math.PI, -45, 45);
      rawYaw = clamp(((nose.x - midX) / eyeDist) * 80, -60, 60);
      rawPitch = clamp(((midY - nose.y + eyeDist * 0.25) / eyeDist) * 70, -45, 45);
    }

    const hpPrev = this.faceFilter.headPose;
    const headPose: HeadPoseAngles = {
      yaw: a * rawYaw + (1 - a) * hpPrev.yaw,
      pitch: a * rawPitch + (1 - a) * hpPrev.pitch,
      roll: a * rawRoll + (1 - a) * hpPrev.roll,
    };
    this.faceFilter.headPose = headPose;

    let headGesture: HeadGesture = this.faceFilter.lastHeadGesture;
    const elapsed = nowMs - this.faceFilter.lastHeadGestureTime;
    if (this.faceFilter.prevPose && this.faceFilter.prevTime > 0) {
      const dtSec = Math.max(0.01, (nowMs - this.faceFilter.prevTime) / 1000);
      const dPitch = (headPose.pitch - this.faceFilter.prevPose.pitch) / dtSec;
      const dYaw = (headPose.yaw - this.faceFilter.prevPose.yaw) / dtSec;

      if (elapsed >= sensitivity.debounceMs) {
        if (Math.abs(dPitch) > 62) {
          headGesture = 'HEAD_NOD';
          this.faceFilter.lastHeadGesture = headGesture;
          this.faceFilter.lastHeadGestureTime = nowMs;
        } else if (Math.abs(dYaw) > 78) {
          headGesture = 'HEAD_SHAKE';
          this.faceFilter.lastHeadGesture = headGesture;
          this.faceFilter.lastHeadGestureTime = nowMs;
        } else if (elapsed > sensitivity.debounceMs * 1.35) {
          if (headPose.roll < -14) headGesture = 'HEAD_TILT_LEFT';
          else if (headPose.roll > 14) headGesture = 'HEAD_TILT_RIGHT';
          else headGesture = 'NONE';
          this.faceFilter.lastHeadGesture = headGesture;
        }
      }
    }
    this.faceFilter.prevPose = headPose;
    this.faceFilter.prevTime = nowMs;

    let gaze: EyeGazeDirection = 'CENTER';
    if (s.gazeX < -0.24) gaze = 'LOOK_LEFT';
    else if (s.gazeX > 0.24) gaze = 'LOOK_RIGHT';
    else if (s.gazeY < -0.24) gaze = 'LOOK_UP';
    else if (s.gazeY > 0.26) gaze = 'LOOK_DOWN';

    const t = sensitivity.faceExpressionThreshold;
    const blinkThresh = clamp(t + 0.06, 0.35, 0.72);
    const activeExpressions: FaceExpression[] = [];

    const blinkL = s.eyeBlinkLeft > blinkThresh;
    const blinkR = s.eyeBlinkRight > blinkThresh;

    if (blinkL && blinkR) {
      activeExpressions.push('BLINK_BOTH');
      if (!this.faceFilter.wasBlinking) {
        this.faceFilter.blinkCount += 1;
        this.faceFilter.wasBlinking = true;
      }
    } else {
      this.faceFilter.wasBlinking = false;
      if (blinkL && s.eyeBlinkRight < blinkThresh * 0.65) {
        activeExpressions.push('WINK_LEFT');
      } else if (blinkR && s.eyeBlinkLeft < blinkThresh * 0.65) {
        activeExpressions.push('WINK_RIGHT');
      }
    }

    if (s.browRaise > t * 0.85 && s.jawOpen > t * 0.85) activeExpressions.push('SURPRISED');
    if (s.smile > t) activeExpressions.push('SMILE');
    if (s.jawOpen > t) activeExpressions.push('MOUTH_OPEN');
    if (s.browRaise > t) activeExpressions.push('BROW_RAISE');
    if (s.browFurrow > t * 0.9 || (s.browFurrow > t * 0.65 && s.mouthFrown > t * 0.65)) {
      activeExpressions.push('ANGRY_FROWN');
    }
    if (s.cheekPuff > t) activeExpressions.push('CHEEK_PUFF');
    if (s.mouthPucker > t) activeExpressions.push('PUCKER');

    const expression: FaceExpression = activeExpressions.length > 0 ? activeExpressions[0] : 'NEUTRAL';

    return {
      detected: true,
      landmarks,
      expression,
      activeExpressions,
      headGesture,
      headPose,
      gaze,
      scores: s,
      blinkCount: this.faceFilter.blinkCount,
    };
  }

  private processHand(
    raw: Vec3[],
    handedness: 'Left' | 'Right',
    id: 1 | 2,
    filter: PerHandFilter,
    nowMs: number,
    dtSec: number,
    minCutoff: number,
    speedBeta: number,
    sensitivity: SensitivityConfig,
    neuralGesture = 'None',
    neuralConfidence = 0
  ): TrackedHand {
    const smoothed = filter.bank.filterAll(raw, dtSec, minCutoff, speedBeta);

    const wrist = smoothed[0];
    const indexMcp = smoothed[5];
    const middleMcp = smoothed[9];
    const pinkyMcp = smoothed[17];

    const palmScale = Math.max(0.035, dist2D(wrist, middleMcp));
    const center = {
      x: (wrist.x + indexMcp.x + pinkyMcp.x) / 3,
      y: (wrist.y + indexMcp.y + pinkyMcp.y) / 3,
    };
    const indexTip = { x: smoothed[8].x, y: smoothed[8].y };

    const rawWrist = raw[0];
    const rawMiddleMcp = raw[9];
    const rawScale = Math.max(0.035, dist2D(rawWrist, rawMiddleMcp));
    const rawCenter = {
      x: (rawWrist.x + raw[5].x + raw[17].x) / 3,
      y: (rawWrist.y + raw[5].y + raw[17].y) / 3,
    };

    let dx = 0;
    let dy = 0;
    let dz = 0;
    let scaleVel = 0;
    if (filter.prevCenter && filter.prevTimestamp > 0) {
      const dt = Math.max(0.008, (nowMs - filter.prevTimestamp) / 1000);
      dx = (rawCenter.x - filter.prevCenter.x) / dt;
      dy = (rawCenter.y - filter.prevCenter.y) / dt;
      scaleVel = (rawScale - (filter.prevScale ?? rawScale)) / dt;
      dz = -scaleVel;
    }
    filter.prevCenter = rawCenter;
    filter.prevScale = rawScale;
    filter.prevTimestamp = nowMs;

    const rawPinkyMcp = raw[17];
    const fingers: FingerStates = {
      thumb: dist2D(raw[4], rawPinkyMcp) > dist2D(raw[3], rawPinkyMcp) * 1.07,
      index: dist2D(raw[8], rawWrist) > dist2D(raw[6], rawWrist) * 1.11,
      middle: dist2D(raw[12], rawWrist) > dist2D(raw[10], rawWrist) * 1.11,
      ring: dist2D(raw[16], rawWrist) > dist2D(raw[14], rawWrist) * 1.11,
      pinky: dist2D(raw[20], rawWrist) > dist2D(raw[18], rawWrist) * 1.11,
    };

    const pinchDist = dist2D(raw[4], raw[8]) / rawScale;
    const enterPinch = sensitivity.pinchThreshold;
    const exitPinch = sensitivity.pinchThreshold + 0.05;
    if (!filter.isPinching && pinchDist < enterPinch) {
      filter.isPinching = true;
    } else if (filter.isPinching && pinchDist > exitPinch) {
      filter.isPinching = false;
    }

    const pose = this.classifyPose(raw, fingers, filter.isPinching, neuralGesture, neuralConfidence);

    const elapsed = nowMs - filter.lastDynamicTime;
    const swipeThresh = sensitivity.swipeVelocityThreshold;
    if (elapsed >= sensitivity.debounceMs) {
      if (dx > swipeThresh) {
        filter.lastDynamic = 'SWIPE_RIGHT';
        filter.lastDynamicTime = nowMs;
      } else if (dx < -swipeThresh) {
        filter.lastDynamic = 'SWIPE_LEFT';
        filter.lastDynamicTime = nowMs;
      } else if (scaleVel > swipeThresh * 0.30) {
        filter.lastDynamic = 'PUSH_FORWARD';
        filter.lastDynamicTime = nowMs;
      } else if (scaleVel < -swipeThresh * 0.30) {
        filter.lastDynamic = 'PULL_BACK';
        filter.lastDynamicTime = nowMs;
      } else if (elapsed > sensitivity.debounceMs * 1.3) {
        filter.lastDynamic = 'NONE';
      }
    }

    const rollAngle =
      (Math.atan2(middleMcp.x - wrist.x, -(middleMcp.y - wrist.y)) * 180) / Math.PI;

    return {
      id,
      handedness,
      landmarks: raw,
      smoothed,
      center,
      indexTip,
      velocity: { dx, dy, dz, speed: Math.hypot(dx, dy) },
      pinchDist,
      palmScale,
      fingers,
      pose,
      neuralGesture,
      neuralConfidence,
      dynamic: filter.lastDynamic,
      rollAngle: clamp(rollAngle, -90, 90),
    };
  }

  private classifyPose(
    lms: Vec3[],
    fingers: FingerStates,
    isPinching: boolean,
    neuralGesture: string,
    neuralConfidence: number
  ): HandPose {
    if (isPinching) return 'PINCH';

    // Fuse MediaPipe neural GestureRecognizer classifications when confidence is strong
    if (neuralConfidence >= 0.62) {
      if (neuralGesture === 'Victory') return 'VICTORY';
      if (neuralGesture === 'ILoveYou') return 'I_LOVE_YOU';
      if (neuralGesture === 'Thumb_Down') return 'THUMB_DOWN';
      if (neuralGesture === 'Thumb_Up') return 'THUMBS_UP';
      if (neuralGesture === 'Open_Palm') return 'OPEN_PALM';
      if (neuralGesture === 'Closed_Fist') return 'FIST';
      if (neuralGesture === 'Pointing_Up') return 'POINT';
    }

    const nonThumbCount = [fingers.index, fingers.middle, fingers.ring, fingers.pinky].filter(Boolean).length;
    if (nonThumbCount >= 4) return 'OPEN_PALM';
    if (nonThumbCount === 0 && fingers.thumb && lms[4].y < lms[2].y - 0.018) return 'THUMBS_UP';
    if (nonThumbCount === 0 && fingers.thumb && lms[4].y > lms[2].y + 0.02) return 'THUMB_DOWN';
    if (fingers.index && fingers.middle && !fingers.ring && !fingers.pinky) return 'VICTORY';
    if (nonThumbCount === 0) return 'FIST';
    if (fingers.index && !fingers.middle && !fingers.ring && !fingers.pinky) return 'POINT';
    return 'NONE';
  }

  private buildTelemetry(
    hands: TrackedHand[],
    face: TrackedFace | null,
    pose: TrackedPose | null,
    objects: DetectedObject[],
    benchmarks: TaskBenchmarks,
    fps: number,
    nowMs: number,
    dtSec: number,
    minCutoff: number,
    speedBeta: number,
    options: {
      handMode: 1 | 2;
      palmStopDefault: boolean;
      sensitivity: SensitivityConfig;
      bindings: BindingRule[];
      calibratedOffset: number;
    }
  ): ControllerTelemetry {
    const { handMode, palmStopDefault, sensitivity, bindings, calibratedOffset } = options;

    const matchBodyTrigger = (trigger: string): boolean => {
      if (!pose?.detected) return false;
      if (trigger === 'BODY_LEAN_LEFT' && pose.lean === 'LEAN_LEFT') return true;
      if (trigger === 'BODY_LEAN_RIGHT' && pose.lean === 'LEAN_RIGHT') return true;
      if (trigger === 'HANDS_UP' && pose.stance === 'HANDS_UP') return true;
      if (trigger === 'CROUCH' && pose.stance === 'CROUCH') return true;
      return false;
    };

    const hasStopRuleMatch = bindings.some((rule) => {
      if (!rule.enabled || rule.action !== 'STOP') return false;
      if (rule.handScope === 'BODY' || rule.handScope === 'ANY') {
        if (matchBodyTrigger(rule.trigger)) return true;
      }
      if (rule.handScope === 'FACE' || rule.handScope === 'ANY') {
        if (face?.detected && (face.activeExpressions.includes(rule.trigger as FaceExpression) || face.headGesture === rule.trigger)) {
          return true;
        }
      }
      if (rule.handScope !== 'FACE' && rule.handScope !== 'BODY') {
        return hands.some((h) => {
          if (rule.handScope === 'HAND_1' && h.id !== 1) return false;
          if (rule.handScope === 'HAND_2' && h.id !== 2) return false;
          return h.pose === rule.trigger || h.dynamic === rule.trigger;
        });
      }
      return false;
    });

    const palmOpenDetected = hands.some((h) => h.pose === 'OPEN_PALM');
    const stoppedByPalm = (palmStopDefault && palmOpenDetected) || hasStopRuleMatch;

    let rawAngle = 0;
    let isWheelTilting = false;

    if (!stoppedByPalm) {
      if (handMode === 2 && hands.length >= 2) {
        const h1 = hands[0];
        const h2 = hands[1];
        const p1 = { x: (h1.smoothed[0].x + h1.smoothed[5].x) * 0.5, y: (h1.smoothed[0].y + h1.smoothed[5].y) * 0.5 };
        const p2 = { x: (h2.smoothed[0].x + h2.smoothed[5].x) * 0.5, y: (h2.smoothed[0].y + h2.smoothed[5].y) * 0.5 };
        const angleDeg = (Math.atan2(p2.y - p1.y, Math.max(0.02, p2.x - p1.x)) * 180) / Math.PI;
        rawAngle = clamp(angleDeg * 1.45 - calibratedOffset, -90, 90);
        if (Math.abs(rawAngle) > sensitivity.steeringDeadzone) isWheelTilting = true;
      } else if (hands.length >= 1) {
        const h1 = hands[0];
        const offsetDeg = (h1.center.x - 0.5) * 180;
        const blended = offsetDeg * 0.72 + h1.rollAngle * 0.45 - calibratedOffset;
        rawAngle = clamp(blended, -90, 90);
        if (Math.abs(rawAngle) > sensitivity.steeringDeadzone) isWheelTilting = true;
      } else if (pose && pose.detected && Math.abs(pose.shoulderTiltDeg) > 4) {
        // Full-body BlazePose shoulder-lean steering fallback when hands are free
        rawAngle = clamp(pose.shoulderTiltDeg * 2.4 - calibratedOffset, -90, 90);
      } else if (face && face.detected) {
        rawAngle = clamp(face.headPose.roll * 2.1 - calibratedOffset, -90, 90);
      }
    }

    const filteredAngle = this.steerFilter.filter(rawAngle, dtSec, minCutoff * 0.9, speedBeta * 0.6);
    const steeringAngle = stoppedByPalm || Math.abs(filteredAngle) < sensitivity.steeringDeadzone ? 0 : filteredAngle;
    const steeringNormalized = clamp(steeringAngle / 72, -1, 1);

    if (isWheelTilting && !stoppedByPalm) {
      for (const h of hands) {
        if (h.dynamic === 'NONE') h.dynamic = 'WHEEL_TILT';
      }
    }

    const gain = clamp(sensitivity.cursorGain ?? 1.45, 0.8, 2.2);
    let cursorActive = false;
    let cursorClicking = false;
    let cursorRightClicking = false;

    if (!stoppedByPalm && hands.length >= 1) {
      cursorActive = true;
      const tip = hands[0].indexTip;
      const mappedX = clamp(0.5 + (tip.x - 0.5) * gain, 0.01, 0.99);
      const mappedY = clamp(0.5 + (tip.y - 0.5) * gain, 0.01, 0.99);
      const fx = this.cursorFilterX.filter(mappedX, dtSec, 1.4, 2.2);
      const fy = this.cursorFilterY.filter(mappedY, dtSec, 1.4, 2.2);
      this.lastCursorPos = { x: fx, y: fy };
    } else if (!stoppedByPalm && face?.detected) {
      cursorActive = true;
      const mappedX = clamp(0.5 + (face.headPose.yaw / 36) * 0.5, 0.02, 0.98);
      const mappedY = clamp(0.5 - (face.headPose.pitch / 26) * 0.5, 0.02, 0.98);
      const fx = this.cursorFilterX.filter(mappedX, dtSec, 1.0, 1.5);
      const fy = this.cursorFilterY.filter(mappedY, dtSec, 1.0, 1.5);
      this.lastCursorPos = { x: fx, y: fy };
    }

    const activeKeysSet = new Set<KeyCode>();
    const activeActionsSet = new Set<ActionName>();

    if (stoppedByPalm) {
      activeActionsSet.add('STOP');
    } else {
      if (Math.abs(steeringAngle) > sensitivity.steeringDeadzone) {
        activeActionsSet.add('STEER');
      }

      for (const rule of bindings) {
        if (!rule.enabled || rule.action === 'STOP') continue;

        if (rule.trigger === 'WHEEL_TILT') {
          const isLeftKey = rule.key === 'ArrowLeft' || rule.key === 'KeyA';
          const isRightKey = rule.key === 'ArrowRight' || rule.key === 'KeyD';
          if (steeringAngle < -sensitivity.steeringDeadzone && isLeftKey) {
            activeKeysSet.add(rule.key);
            activeActionsSet.add(rule.action);
          } else if (steeringAngle > sensitivity.steeringDeadzone && isRightKey) {
            activeKeysSet.add(rule.key);
            activeActionsSet.add(rule.action);
          }
          continue;
        }

        let matched = false;
        if (rule.handScope === 'BODY' || rule.handScope === 'ANY') {
          matched = matchBodyTrigger(rule.trigger);
        }

        if (!matched && (rule.handScope === 'FACE' || rule.handScope === 'ANY')) {
          if (face && face.detected) {
            if (
              face.activeExpressions.includes(rule.trigger as FaceExpression) ||
              face.headGesture === (rule.trigger as HeadGesture)
            ) {
              matched = true;
            }
          }
        }

        if (!matched && rule.handScope !== 'FACE' && rule.handScope !== 'BODY') {
          matched = hands.some((h) => {
            if (rule.handScope === 'HAND_1' && h.id !== 1) return false;
            if (rule.handScope === 'HAND_2' && h.id !== 2) return false;
            return h.pose === rule.trigger || h.dynamic === rule.trigger;
          });
        }

        if (matched) {
          if (rule.key && rule.key !== 'NONE') activeKeysSet.add(rule.key);
          activeActionsSet.add(rule.action);
        }
      }
    }

    cursorClicking = !stoppedByPalm && (activeActionsSet.has('MOUSE_LEFT') || activeKeysSet.has('MOUSE_LEFT'));
    cursorRightClicking = !stoppedByPalm && (activeActionsSet.has('MOUSE_RIGHT') || activeKeysSet.has('MOUSE_RIGHT'));

    const cursor: CursorTelemetry = {
      x: this.lastCursorPos.x,
      y: this.lastCursorPos.y,
      active: cursorActive || stoppedByPalm,
      clicking: cursorClicking,
      rightClicking: cursorRightClicking,
      frozen: stoppedByPalm,
    };

    const throttle = stoppedByPalm ? 0 : activeActionsSet.has('GAS') ? 1 : 0;
    const brake = stoppedByPalm ? 1 : activeActionsSet.has('BRAKE') ? 1 : 0;
    const nitro = !stoppedByPalm && activeActionsSet.has('NITRO');
    const fire = !stoppedByPalm && (activeActionsSet.has('FIRE') || cursorClicking);
    const shield = !stoppedByPalm && activeActionsSet.has('SHIELD');

    const gestureTokens: string[] = [];
    if (stoppedByPalm) {
      gestureTokens.push('STOP (OPEN PALM)');
    } else {
      for (const h of hands) {
        const token = h.dynamic !== 'NONE' && h.dynamic !== 'WHEEL_TILT' ? h.dynamic : h.pose;
        if (token !== 'NONE') gestureTokens.push(`H${h.id}:${token}`);
      }
      if (face && face.detected) {
        if (face.expression !== 'NEUTRAL' && face.expression !== 'NONE') {
          gestureTokens.push(`FACE:${face.expression}`);
        }
        if (face.headGesture !== 'NONE') {
          gestureTokens.push(face.headGesture);
        }
      }
      if (pose && pose.detected) {
        if (pose.stance !== 'NEUTRAL') gestureTokens.push(`BODY:${pose.stance}`);
        else if (pose.lean !== 'CENTER') gestureTokens.push(`BODY:${pose.lean}`);
      }
      if (gestureTokens.length === 0 && isWheelTilting) {
        gestureTokens.push('WHEEL_TILT');
      }
    }

    return {
      hands,
      handCount: hands.length,
      face,
      pose,
      objects,
      benchmarks,
      cursor,
      stoppedByPalm,
      fps: Math.round(fps),
      steeringAngle,
      steeringNormalized,
      throttle,
      brake,
      nitro,
      fire,
      shield,
      activeKeys: Array.from(activeKeysSet),
      activeActions: Array.from(activeActionsSet),
      activeGestureLabel:
        gestureTokens.join(' · ') ||
        (hands.length || face?.detected || pose?.detected ? 'NEUTRAL' : 'IDLE'),
      mode: handMode,
      calibratedOffset,
      inputSource: 'CAMERA',
      timestamp: nowMs,
    };
  }

  public dispose() {
    this.gestureRecognizer?.close();
    this.gestureRecognizer = null;
    this.handLandmarker?.close();
    this.handLandmarker = null;
    this.faceLandmarker?.close();
    this.faceLandmarker = null;
    this.poseLandmarker?.close();
    this.poseLandmarker = null;
    this.objectDetector?.close();
    this.objectDetector = null;
    this.imageSegmenter?.close();
    this.imageSegmenter = null;
    this.initPromise = null;
    this.poseInitPromise = null;
    this.objectInitPromise = null;
    this.segmentInitPromise = null;
  }
}

/**
 * Render-frame Landmark Interpolator:
 * Lerps 33-point BlazePose skeleton, 478-point Face mesh, 21-point Dual Hands, and Object boxes
 * at full 60-120Hz monitor refresh rate so every overlay moves like liquid butter.
 */
export class SmoothMeshRenderer {
  private dispHands: Map<number, Vec3[]> = new Map();
  private dispFace: Vec3[] | null = null;
  private dispPose: Vec3[] | null = null;

  public reset() {
    this.dispHands.clear();
    this.dispFace = null;
    this.dispPose = null;
  }

  private lerpPts(prev: Vec3[] | undefined | null, target: Vec3[], factor: number): Vec3[] {
    if (!prev || prev.length !== target.length) {
      return target.map((p) => ({ ...p }));
    }
    const out: Vec3[] = new Array(target.length);
    for (let i = 0; i < target.length; i++) {
      out[i] = {
        x: prev[i].x + (target[i].x - prev[i].x) * factor,
        y: prev[i].y + (target[i].y - prev[i].y) * factor,
        z: prev[i].z + (target[i].z - prev[i].z) * factor,
      };
    }
    return out;
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    telemetry: ControllerTelemetry,
    dtSec: number,
    showFaceMesh: boolean
  ) {
    const factor = 1 - Math.exp(-Math.max(0.001, dtSec) * 28);

    // 1. EfficientDet Object Detection corner brackets (drawn behind landmarks)
    if (telemetry.objects && telemetry.objects.length > 0) {
      drawObjectsLayer(ctx, w, h, telemetry.objects);
    }

    // 2. Interpolated 33-Point BlazePose Full-Body Skeleton
    if (telemetry.pose && telemetry.pose.detected && telemetry.pose.landmarks.length >= 25) {
      this.dispPose = this.lerpPts(this.dispPose, telemetry.pose.landmarks, factor);
      drawPoseLayer(ctx, w, h, { ...telemetry.pose, landmarks: this.dispPose });
    } else {
      this.dispPose = null;
    }

    // 3. Interpolated 478-Point Face Mesh & Contours
    if (telemetry.face && telemetry.face.detected && telemetry.face.landmarks.length >= 468) {
      this.dispFace = this.lerpPts(this.dispFace, telemetry.face.landmarks, factor);
      drawFaceOverlay(ctx, w, h, { ...telemetry.face, landmarks: this.dispFace }, showFaceMesh);
    } else {
      this.dispFace = null;
    }

    // 4. Interpolated Dual-Hand Skeletons + Neural Gesture Tags
    const activeIds = new Set<number>();
    const interpolatedHands: TrackedHand[] = telemetry.hands.map((hand) => {
      activeIds.add(hand.id);
      const pts = this.lerpPts(this.dispHands.get(hand.id), hand.smoothed, factor);
      this.dispHands.set(hand.id, pts);
      return {
        ...hand,
        smoothed: pts,
        center: {
          x: (pts[0].x + pts[5].x + pts[17].x) / 3,
          y: (pts[0].y + pts[5].y + pts[17].y) / 3,
        },
        indexTip: { x: pts[8].x, y: pts[8].y },
      };
    });

    for (const id of Array.from(this.dispHands.keys())) {
      if (!activeIds.has(id)) this.dispHands.delete(id);
    }

    drawHandsLayer(ctx, w, h, interpolatedHands, telemetry.stoppedByPalm);
  }
}

function drawPoseLayer(ctx: CanvasRenderingContext2D, w: number, h: number, pose: TrackedPose) {
  const pts = pose.landmarks;
  ctx.save();
  ctx.strokeStyle = pose.stance === 'HANDS_UP' ? 'rgba(52, 211, 153, 0.85)' : 'rgba(167, 139, 250, 0.68)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  for (const [a, b] of POSE_CONNECTIONS) {
    const pa = pts[a];
    const pb = pts[b];
    if (!pa || !pb) continue;
    ctx.beginPath();
    ctx.moveTo(pa.x * w, pa.y * h);
    ctx.lineTo(pb.x * w, pb.y * h);
    ctx.stroke();
  }

  const keyJoints = [11, 12, 13, 14, 15, 16, 23, 24];
  for (const idx of keyJoints) {
    const pt = pts[idx];
    if (!pt) continue;
    ctx.fillStyle = '#c4b5fd';
    ctx.beginPath();
    ctx.arc(pt.x * w, pt.y * h, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawObjectsLayer(ctx: CanvasRenderingContext2D, w: number, h: number, objects: DetectedObject[]) {
  ctx.save();
  ctx.font = '600 10px "JetBrains Mono", monospace';
  for (const obj of objects) {
    const x = obj.box.x * w;
    const y = obj.box.y * h;
    const bw = obj.box.w * w;
    const bh = obj.box.h * h;
    const corner = Math.min(18, bw * 0.25, bh * 0.25);

    ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(x, y + corner); ctx.lineTo(x, y); ctx.lineTo(x + corner, y);
    // Top-right
    ctx.moveTo(x + bw - corner, y); ctx.lineTo(x + bw, y); ctx.lineTo(x + bw, y + corner);
    // Bottom-right
    ctx.moveTo(x + bw, y + bh - corner); ctx.lineTo(x + bw, y + bh); ctx.lineTo(x + bw - corner, y + bh);
    // Bottom-left
    ctx.moveTo(x + corner, y + bh); ctx.lineTo(x, y + bh); ctx.lineTo(x, y + bh - corner);
    ctx.stroke();

    const label = `${obj.label.toUpperCase()} ${Math.round(obj.score * 100)}%`;
    const tw = ctx.measureText(label).width;
    const ly = Math.max(16, y - 6);
    ctx.fillStyle = 'rgba(7, 9, 15, 0.82)';
    ctx.fillRect(x, ly - 11, tw + 10, 15);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(label, x + 5, ly);
  }
  ctx.restore();
}

export function drawFaceOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  face: TrackedFace,
  showMesh: boolean
) {
  if (!face.detected || face.landmarks.length < 468) return;
  const pts = face.landmarks;

  const drawConnections = (
    connections: { start: number; end: number }[],
    stroke: string,
    lineWidth: number
  ) => {
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const c of connections) {
      const a = pts[c.start];
      const b = pts[c.end];
      if (!a || !b) continue;
      ctx.moveTo(a.x * w, a.y * h);
      ctx.lineTo(b.x * w, b.y * h);
    }
    ctx.stroke();
    ctx.restore();
  };

  if (showMesh) {
    drawConnections(FaceLandmarker.FACE_LANDMARKS_TESSELATION, 'rgba(148, 163, 184, 0.16)', 0.7);
  }

  drawConnections(FaceLandmarker.FACE_LANDMARKS_FACE_OVAL, 'rgba(226, 232, 240, 0.4)', 1.3);
  drawConnections(FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW, 'rgba(167, 139, 250, 0.88)', 1.75);
  drawConnections(FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW, 'rgba(167, 139, 250, 0.88)', 1.75);
  drawConnections(FaceLandmarker.FACE_LANDMARKS_LEFT_EYE, 'rgba(56, 189, 248, 0.88)', 1.45);
  drawConnections(FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE, 'rgba(56, 189, 248, 0.88)', 1.45);
  drawConnections(FaceLandmarker.FACE_LANDMARKS_LIPS, 'rgba(52, 211, 153, 0.85)', 1.65);

  if (pts.length >= 478) {
    drawConnections(FaceLandmarker.FACE_LANDMARKS_LEFT_IRIS, '#38bdf8', 1.85);
    drawConnections(FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS, '#38bdf8', 1.85);
  }

  const nose = pts[1];
  if (nose) {
    const nx = nose.x * w;
    const ny = nose.y * h;
    const vx = nx + (face.headPose.yaw / 60) * 58;
    const vy = ny - (face.headPose.pitch / 45) * 46;
    ctx.save();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.lineTo(vx, vy);
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(vx, vy, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const top = pts[10];
  if (top) {
    const label =
      face.headGesture !== 'NONE'
        ? `${face.expression} · ${face.headGesture}`
        : `${face.expression} · ${face.gaze}`;
    ctx.save();
    ctx.font = '600 10px "JetBrains Mono", monospace';
    const textW = ctx.measureText(label).width;
    const lx = clamp(top.x * w - textW * 0.5, 10, w - textW - 14);
    const ly = clamp(top.y * h - 16, 20, h - 12);
    ctx.fillStyle = 'rgba(7, 9, 15, 0.82)';
    ctx.fillRect(lx - 5, ly - 11, textW + 10, 16);
    ctx.fillStyle = '#34d399';
    ctx.fillText(label, lx, ly);
    ctx.restore();
  }
}

function drawHandsLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  hands: TrackedHand[],
  stoppedByPalm: boolean
) {
  if (hands.length === 0) return;

  if (hands.length === 2 && !stoppedByPalm) {
    const p1 = { x: hands[0].center.x * w, y: hands[0].center.y * h };
    const p2 = { x: hands[1].center.x * w, y: hands[1].center.y * h };
    const mx = (p1.x + p2.x) * 0.5;
    const my = (p1.y + p2.y) * 0.5;
    const radius = Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.5;

    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(24, radius), 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.restore();
  }

  for (const hand of hands) {
    const isStopPalm = stoppedByPalm && hand.pose === 'OPEN_PALM';
    const primary = isStopPalm ? '#f43f5e' : hand.id === 1 ? '#38bdf8' : '#fbbf24';
    const glow = isStopPalm
      ? 'rgba(244, 63, 94, 0.35)'
      : hand.id === 1
        ? 'rgba(56, 189, 248, 0.35)'
        : 'rgba(251, 191, 36, 0.35)';
    const pts = hand.smoothed;

    ctx.save();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = pts[a];
      const pb = pts[b];
      ctx.beginPath();
      ctx.moveTo(pa.x * w, pa.y * h);
      ctx.lineTo(pb.x * w, pb.y * h);
      ctx.stroke();
    }

    if (hand.pinchDist < 0.5) {
      ctx.strokeStyle = hand.pose === 'PINCH' ? '#34d399' : 'rgba(248,250,252,0.45)';
      ctx.lineWidth = hand.pose === 'PINCH' ? 2.6 : 1.2;
      ctx.beginPath();
      ctx.moveTo(pts[4].x * w, pts[4].y * h);
      ctx.lineTo(pts[8].x * w, pts[8].y * h);
      ctx.stroke();
    }

    const tips = new Set([4, 8, 12, 16, 20]);
    for (let i = 0; i < pts.length; i++) {
      const px = pts[i].x * w;
      const py = pts[i].y * h;
      const isTip = tips.has(i);
      if (isTip) {
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(px, py, 7.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = isTip ? '#f8fafc' : primary;
      ctx.beginPath();
      ctx.arc(px, py, isTip ? 3.3 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    const confSuffix =
      !isStopPalm && hand.neuralConfidence >= 0.62 && hand.neuralGesture !== 'None'
        ? ` ${Math.round(hand.neuralConfidence * 100)}%`
        : '';
    const tag = isStopPalm ? `H${hand.id} STOP` : `H${hand.id} ${hand.pose}${confSuffix}`;
    ctx.font = '600 10px "JetBrains Mono", monospace';
    const textW = ctx.measureText(tag).width;
    const lx = clamp(hand.center.x * w - textW * 0.5, 8, w - textW - 14);
    const ly = clamp(pts[12].y * h - 14, 18, h - 10);
    ctx.fillStyle = 'rgba(7, 9, 15, 0.82)';
    ctx.fillRect(lx - 5, ly - 11, textW + 10, 16);
    ctx.fillStyle = primary;
    ctx.fillText(tag, lx, ly);
    ctx.restore();
  }
}
