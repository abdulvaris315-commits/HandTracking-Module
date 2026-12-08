import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { MapperTab } from './components/MapperTab';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ProfilesPythonTab } from './components/ProfilesPythonTab';
import { TestTab } from './components/TestTab';
import { type AppTab, TopBar } from './components/TopBar';
import { TrackingStudioTab } from './components/TrackingStudioTab';
import { VirtualCursorOverlay } from './components/VirtualCursorOverlay';
import { PrecisionHandTracker } from './engine/handTracker';
import type {
  BackgroundMode,
  ControllerProfile,
  ControllerTelemetry,
  SavedTelemetryClip,
  StorageState,
} from './types/controller';
import { loadStorageState, saveStorageState } from './utils/storage';

function createIdleTelemetry(mode: 1 | 2, calibratedOffset: number): ControllerTelemetry {
  return {
    hands: [],
    handCount: 0,
    face: null,
    pose: null,
    objects: [],
    benchmarks: {
      handsMs: 0,
      faceMs: 0,
      poseMs: 0,
      objectsMs: 0,
      segmentMs: 0,
      totalMs: 0,
      delegate: 'GPU',
    },
    cursor: { x: 0.5, y: 0.5, active: false, clicking: false, rightClicking: false, frozen: false },
    stoppedByPalm: false,
    fps: 0,
    steeringAngle: 0,
    steeringNormalized: 0,
    throttle: 0,
    brake: 0,
    nitro: false,
    fire: false,
    shield: false,
    activeKeys: [],
    activeActions: [],
    activeGestureLabel: 'IDLE',
    mode,
    calibratedOffset,
    inputSource: 'IDLE',
    timestamp: 0,
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('tracker');
  const [storage, setStorage] = useState<StorageState>(() => loadStorageState());
  const [enableHands, setEnableHands] = useState(true);
  const [enableFace, setEnableFace] = useState(true);
  const [enablePose, setEnablePose] = useState(false);
  const [enableObjects, setEnableObjects] = useState(false);
  const [backgroundMode, setBackgroundMode] = useState<BackgroundMode>('none');
  const [cursorEnabled, setCursorEnabled] = useState(true);
  const [mirror, setMirror] = useState(true);
  const [paused, setPaused] = useState(false);
  const [calibratedOffset, setCalibratedOffset] = useState(0);

  const [cameraState, setCameraState] = useState<'off' | 'starting' | 'active' | 'error'>('off');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackerRef = useRef<PrecisionHandTracker | null>(null);

  const activeProfile = useMemo<ControllerProfile>(() => {
    return (
      storage.profiles.find((p) => p.id === storage.activeProfileId) ??
      storage.profiles[0]
    );
  }, [storage.activeProfileId, storage.profiles]);

  const activeProfileRef = useRef(activeProfile);
  activeProfileRef.current = activeProfile;

  const enableHandsRef = useRef(enableHands);
  enableHandsRef.current = enableHands;

  const enableFaceRef = useRef(enableFace);
  enableFaceRef.current = enableFace;

  const enablePoseRef = useRef(enablePose);
  enablePoseRef.current = enablePose;

  const enableObjectsRef = useRef(enableObjects);
  enableObjectsRef.current = enableObjects;

  const backgroundModeRef = useRef(backgroundMode);
  backgroundModeRef.current = backgroundMode;

  const mirrorRef = useRef(mirror);
  mirrorRef.current = mirror;

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const calibratedOffsetRef = useRef(calibratedOffset);
  calibratedOffsetRef.current = calibratedOffset;

  const telemetryRef = useRef<ControllerTelemetry>(
    createIdleTelemetry(activeProfile.handMode, 0)
  );
  const [telemetry, setTelemetry] = useState<ControllerTelemetry>(() =>
    createIdleTelemetry(activeProfile.handMode, 0)
  );

  useEffect(() => {
    saveStorageState(storage);
  }, [storage]);

  useEffect(() => {
    if (cameraState !== 'active') {
      const idle = createIdleTelemetry(activeProfile.handMode, calibratedOffset);
      telemetryRef.current = idle;
      setTelemetry(idle);
    }
  }, [activeProfile.handMode, calibratedOffset, cameraState]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    trackerRef.current?.resetFilters();
    setPaused(false);
    setCameraState('off');
    const idle = createIdleTelemetry(activeProfileRef.current.handMode, calibratedOffsetRef.current);
    telemetryRef.current = idle;
    setTelemetry(idle);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setCameraState('starting');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Webcam API is unavailable in this browser context.');
      setCameraState('error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 960 },
          height: { ideal: 540 },
          frameRate: { ideal: 60 },
          facingMode: 'user',
        },
        audio: false,
      });

      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }

      if (!trackerRef.current) {
        trackerRef.current = new PrecisionHandTracker();
      }
      await trackerRef.current.initialize();
      trackerRef.current.resetFilters();

      setPaused(false);
      setCameraState('active');
    } catch (err) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      const message =
        err instanceof Error ? err.message : 'Unable to access webcam or initialize vision models.';
      setCameraError(message);
      setCameraState('error');
    }
  }, []);

  const handleToggleCamera = useCallback(() => {
    if (cameraState === 'active') {
      stopCamera();
    } else if (cameraState !== 'starting') {
      void startCamera();
    }
  }, [cameraState, startCamera, stopCamera]);

  useEffect(() => {
    if (cameraState !== 'active') return;
    let rafId = 0;
    let lastUiSync = 0;

    const tick = (now: number) => {
      if (!pausedRef.current) {
        const video = videoRef.current;
        const tracker = trackerRef.current;
        if (video && tracker) {
          const prof = activeProfileRef.current;
          const next = tracker.detectFrame(video, now, {
            handMode: prof.handMode,
            enableHands: enableHandsRef.current,
            enableFace: enableFaceRef.current,
            enablePose: enablePoseRef.current,
            enableObjects: enableObjectsRef.current,
            backgroundMode: backgroundModeRef.current,
            palmStopDefault: prof.palmStopDefault,
            mirror: mirrorRef.current,
            sensitivity: prof.sensitivity,
            bindings: prof.bindings,
            calibratedOffset: calibratedOffsetRef.current,
          });
          if (next) {
            telemetryRef.current = next;
            if (now - lastUiSync >= 40) {
              lastUiSync = now;
              setTelemetry(next);
            }
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [cameraState]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      trackerRef.current?.dispose();
    };
  }, []);

  const handleCalibrateCenter = useCallback(() => {
    const current = telemetryRef.current;
    if (current.handCount > 0 || current.face?.detected) {
      const nextOffset = Math.max(-45, Math.min(45, current.calibratedOffset + current.steeringAngle));
      setCalibratedOffset(nextOffset);
    } else {
      setCalibratedOffset(0);
    }
  }, []);

  const handleResetBlinks = useCallback(() => {
    trackerRef.current?.resetBlinkCount();
  }, []);

  const handleUpdateActiveProfile = useCallback(
    (updater: (prev: ControllerProfile) => ControllerProfile) => {
      setStorage((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === prev.activeProfileId ? updater(p) : p
        ),
      }));
    },
    []
  );

  const handleChangeHandMode = useCallback(
    (mode: 1 | 2) => {
      handleUpdateActiveProfile((p) => ({
        ...p,
        handMode: mode,
        updatedAt: new Date().toISOString(),
      }));
    },
    [handleUpdateActiveProfile]
  );

  const handleImportProfile = useCallback((imported: ControllerProfile) => {
    setStorage((prev) => ({
      ...prev,
      activeProfileId: imported.id,
      profiles: [imported, ...prev.profiles],
    }));
  }, []);

  const handleSelectProfile = useCallback((id: string) => {
    setStorage((prev) => ({
      ...prev,
      activeProfileId: id,
    }));
  }, []);

  const handleCreateProfile = useCallback((name: string) => {
    setStorage((prev) => {
      const base =
        prev.profiles.find((p) => p.id === prev.activeProfileId) ?? prev.profiles[0];
      const created: ControllerProfile = {
        ...base,
        id: `profile-${Date.now()}`,
        name,
        sensitivity: { ...base.sensitivity },
        bindings: base.bindings.map((b) => ({ ...b })),
        updatedAt: new Date().toISOString(),
      };
      return {
        ...prev,
        activeProfileId: created.id,
        profiles: [created, ...prev.profiles],
      };
    });
  }, []);

  const handleRenameProfile = useCallback((id: string, name: string) => {
    setStorage((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.id === id ? { ...p, name, updatedAt: new Date().toISOString() } : p
      ),
    }));
  }, []);

  const handleDeleteProfile = useCallback((id: string) => {
    setStorage((prev) => {
      if (prev.profiles.length <= 1) return prev;
      const nextProfiles = prev.profiles.filter((p) => p.id !== id);
      const nextActive =
        prev.activeProfileId === id ? nextProfiles[0].id : prev.activeProfileId;
      return {
        ...prev,
        activeProfileId: nextActive,
        profiles: nextProfiles,
      };
    });
  }, []);

  const handleSaveClip = useCallback((clip: SavedTelemetryClip) => {
    setStorage((prev) => ({
      ...prev,
      savedClips: [clip, ...prev.savedClips].slice(0, 40),
    }));
  }, []);

  const handleDeleteClip = useCallback((clipId: string) => {
    setStorage((prev) => ({
      ...prev,
      savedClips: prev.savedClips.filter((c) => c.id !== clipId),
    }));
  }, []);

  return (
    <div id="top" className="relative min-h-screen bg-[#07090f] text-slate-100 overflow-x-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -left-28 -top-32 h-[420px] w-[420px] rounded-full bg-sky-500/12 blur-[120px]" />
        <div className="absolute right-[-120px] top-[18%] h-[460px] w-[460px] rounded-full bg-indigo-500/10 blur-[130px]" />
        <div className="absolute bottom-[-160px] left-[32%] h-[380px] w-[520px] rounded-full bg-slate-600/12 blur-[120px]" />
      </div>

      <video
        ref={videoRef}
        playsInline
        muted
        className="pointer-events-none fixed -left-[9999px] top-0 h-1 w-1 opacity-0"
      />

      {/* Butter-smooth 60fps Virtual Cursor across the entire app */}
      <VirtualCursorOverlay
        enabled={cursorEnabled}
        cameraActive={cameraState === 'active' && !paused}
        telemetryRef={telemetryRef}
      />

      <OfflineIndicator />

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        cameraState={cameraState}
        onToggleCamera={handleToggleCamera}
      />

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          {activeTab === 'tracker' && (
            <TrackingStudioTab
              handMode={activeProfile.handMode}
              onChangeHandMode={handleChangeHandMode}
              enableHands={enableHands}
              onToggleHands={() => setEnableHands((v) => !v)}
              enableFace={enableFace}
              onToggleFace={() => setEnableFace((v) => !v)}
              enablePose={enablePose}
              onTogglePose={() => {
                setEnablePose((v) => {
                  if (!v && cameraState === 'active') void trackerRef.current?.ensurePose();
                  return !v;
                });
              }}
              enableObjects={enableObjects}
              onToggleObjects={() => {
                setEnableObjects((v) => {
                  if (!v && cameraState === 'active') void trackerRef.current?.ensureObjects();
                  return !v;
                });
              }}
              backgroundMode={backgroundMode}
              onCycleBackgroundMode={() => {
                setBackgroundMode((prev) => {
                  const next: BackgroundMode = prev === 'none' ? 'blur' : prev === 'blur' ? 'obsidian' : 'none';
                  if (next !== 'none' && cameraState === 'active') void trackerRef.current?.ensureSegmenter();
                  return next;
                });
              }}
              getMaskCanvas={() => trackerRef.current?.getMaskCanvas() ?? null}
              cursorEnabled={cursorEnabled}
              onToggleCursor={() => setCursorEnabled((v) => !v)}
              mirror={mirror}
              onToggleMirror={() => setMirror((m) => !m)}
              paused={paused}
              onTogglePause={() => setPaused((p) => !p)}
              onCalibrateCenter={handleCalibrateCenter}
              onResetBlinks={handleResetBlinks}
              expressionThreshold={activeProfile.sensitivity.faceExpressionThreshold}
              activePresetName={activeProfile.name}
              cameraState={cameraState}
              cameraError={cameraError}
              onStartCamera={() => void startCamera()}
              videoRef={videoRef}
              telemetryRef={telemetryRef}
              telemetry={telemetry}
              onSaveClip={handleSaveClip}
            />
          )}

          {activeTab === 'test' && (
            <TestTab
              cameraState={cameraState}
              onStartCamera={() => void startCamera()}
              mirror={mirror}
              paused={paused}
              cursorEnabled={cursorEnabled}
              onToggleCursor={() => setCursorEnabled((v) => !v)}
              onCalibrateCenter={handleCalibrateCenter}
              videoRef={videoRef}
              telemetryRef={telemetryRef}
              telemetry={telemetry}
            />
          )}

          {activeTab === 'mapper' && (
            <MapperTab
              profile={activeProfile}
              telemetry={telemetry}
              onUpdateProfile={handleUpdateActiveProfile}
              onImportProfile={handleImportProfile}
              onCalibrateCenter={handleCalibrateCenter}
            />
          )}

          {activeTab === 'profiles' && (
            <ProfilesPythonTab
              storage={storage}
              activeProfile={activeProfile}
              onSelectProfile={handleSelectProfile}
              onCreateProfile={handleCreateProfile}
              onRenameProfile={handleRenameProfile}
              onDeleteProfile={handleDeleteProfile}
              onDeleteClip={handleDeleteClip}
            />
          )}
        </motion.div>
      </main>
    </div>
  );
}
