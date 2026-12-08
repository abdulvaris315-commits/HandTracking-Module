import type { ControllerProfile, KeyCode } from '../types/controller';

const SPECIAL_KEY_MAP: Record<string, string> = {
  ArrowLeft: 'Key.left',
  ArrowRight: 'Key.right',
  ArrowUp: 'Key.up',
  ArrowDown: 'Key.down',
  Space: 'Key.space',
  ShiftLeft: 'Key.shift_l',
  ShiftRight: 'Key.shift_r',
  ControlLeft: 'Key.ctrl_l',
  ControlRight: 'Key.ctrl_r',
  AltLeft: 'Key.alt_l',
  Tab: 'Key.tab',
  Enter: 'Key.enter',
  Escape: 'Key.esc',
  Backspace: 'Key.backspace',
};

function keyCodeToPynput(code: KeyCode): string {
  if (!code || code === 'NONE') return 'None';
  if (
    code === 'CURSOR_MOVE' ||
    code === 'MOUSE_LEFT' ||
    code === 'MOUSE_RIGHT' ||
    code === 'SCROLL_UP' ||
    code === 'SCROLL_DOWN'
  ) {
    return `"${code}"`;
  }
  if (SPECIAL_KEY_MAP[code]) return SPECIAL_KEY_MAP[code];
  if (code.startsWith('Key') && code.length === 4) {
    return `'${code[3].toLowerCase()}'`;
  }
  if (code.startsWith('Digit') && code.length === 6) {
    return `'${code[5]}'`;
  }
  return `'${code.slice(0, 1).toLowerCase()}'`;
}

export const PIP_INSTALL_CMD = 'pip install --upgrade mediapipe opencv-contrib-python numpy pynput';

export function generateRequirementsTxt(): string {
  return `# Kinetix Vision Controller - MediaPipe Tasks Python Dependencies (Python 3.9 - 3.14)
mediapipe>=0.10.20
opencv-contrib-python>=4.10.0
numpy>=1.26.4
absl-py~=2.3
flatbuffers>=24.3.25
pynput>=1.7.7
`;
}

export function generateSwiftPackageSnippet(): string {
  return `// swift-tools-version: 5.8
// Add to your iOS 15+ Xcode project Package.swift (MediaPipe Tasks Vision 1.3.0)
dependencies: [
    .package(url: "https://github.com/google-ai-edge/mediapipe", from: "1.3.0")
],
targets: [
    .target(
        name: "YourApp",
        dependencies: [
            .product(name: "MediaPipeTasksVision", package: "mediapipe"),
            .product(name: "MediaPipeTasksCommon", package: "mediapipe"),
        ]
    )
]`;
}

export function generateWindowsInstallerBat(): string {
  return `@echo off
title Kinetix MediaPipe Tasks v1.3 Controller Installer
echo ====================================================
echo   Installing Kinetix MediaPipe Tasks Vision Driver
echo ====================================================
python --version >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Python 3.9-3.14 not found. Install from https://www.python.org/downloads/
  pause
  exit /b 1
)
echo Installing MediaPipe Tasks dependencies (mediapipe, opencv-contrib-python, numpy, pynput)...
pip install --upgrade mediapipe opencv-contrib-python numpy pynput
if errorlevel 1 (
  echo [ERROR] Package installation failed.
  pause
  exit /b 1
)
echo.
echo Installation complete! Starting Kinetix Tasks Controller...
echo Keep kinetix_controller.py in the same folder as this script.
python "%~dp0kinetix_controller.py"
pause
`;
}

export function generateMacLinuxInstallerSh(): string {
  return `#!/usr/bin/env bash
set -e
echo "===================================================="
echo "  Installing Kinetix MediaPipe Tasks Vision Driver"
echo "===================================================="
if ! command -v python3 >/dev/null 2>&1; then
  echo "[ERROR] python3 is required. Please install Python 3.9 - 3.14."
  exit 1
fi
python3 -m pip install --upgrade mediapipe opencv-contrib-python numpy pynput
echo "Installed! Launching kinetix_controller.py..."
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
python3 "$SCRIPT_DIR/kinetix_controller.py"
`;
}

export function generateHandControllerPython(profile: ControllerProfile): string {
  const { sensitivity, handMode, bindings, name, palmStopDefault, gamePreset } = profile;
  const enabledBindings = bindings.filter((b) => b.enabled);

  const steerLeftKey =
    enabledBindings.find((b) => b.trigger === 'WHEEL_TILT' && (b.key === 'ArrowLeft' || b.key === 'KeyA'))?.key ??
    'KeyA';
  const steerRightKey =
    enabledBindings.find((b) => b.trigger === 'WHEEL_TILT' && (b.key === 'ArrowRight' || b.key === 'KeyD'))?.key ??
    'KeyD';

  const bindingLines = enabledBindings
    .filter((b) => b.trigger !== 'WHEEL_TILT')
    .map((b) => {
      const pyKey = keyCodeToPynput(b.key);
      return `    {"scope": "${b.handScope}", "trigger": "${b.trigger}", "action": "${b.action}", "key": ${pyKey}},`;
    })
    .join('\n');

  const usesFace = enabledBindings.some((b) => b.handScope === 'FACE' || b.handScope === 'ANY');
  const usesPose = enabledBindings.some((b) => b.handScope === 'BODY');
  const usesCursor = enabledBindings.some(
    (b) =>
      b.action === 'CURSOR_MOVE' ||
      b.action === 'MOUSE_LEFT' ||
      b.action === 'MOUSE_RIGHT' ||
      b.key === 'CURSOR_MOVE' ||
      b.key === 'MOUSE_LEFT'
  );

  return `"""
Kinetix Vision Controller - MediaPipe Tasks Python API (v1.3.0 Architecture)
Zero-Delay OS Mouse Cursor, Neural GestureRecognizer, 478-pt Face & BlazePose PC Game Bridge
Profile: ${name} (Preset: ${gamePreset})
Mode: ${handMode}-Hand + Face Blendshapes + BlazePose | Open Palm = STOP: ${palmStopDefault ? 'ON' : 'OFF'}
Python: 3.9 - 3.14 | Install: ${PIP_INSTALL_CMD}
"""

import math
import pathlib
import threading
import time
import tkinter as tk
import urllib.request

import cv2
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision
from pynput.keyboard import Controller as KeyboardController, Key
from pynput.mouse import Button, Controller as MouseController

# === Official MediaPipe Tasks Model Assets (auto-cached on first run) ===
MODEL_DIR = pathlib.Path.home() / ".kinetix_models"
GESTURE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task"
FACE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"
POSE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task"

# === Synced Profile & Zero-Delay Calibration Constants ===
HAND_MODE = ${handMode}
ENABLE_FACE = ${usesFace ? 'True' : 'False'}
ENABLE_POSE = ${usesPose ? 'True' : 'False'}
ENABLE_CURSOR = ${usesCursor ? 'True' : 'False'}
PALM_STOP_DEFAULT = ${palmStopDefault ? 'True' : 'False'}

ONE_EURO_MIN_CUTOFF = ${(0.8 + sensitivity.emaAlpha * 4.2).toFixed(2)}
ONE_EURO_BETA = ${(0.35 + sensitivity.emaAlpha * 1.1).toFixed(2)}
CURSOR_GAIN = ${(sensitivity.cursorGain ?? 1.45).toFixed(2)}
PINCH_THRESHOLD = ${sensitivity.pinchThreshold.toFixed(2)}
STEERING_DEADZONE_DEG = ${sensitivity.steeringDeadzone.toFixed(1)}
SWIPE_VELOCITY_THRESHOLD = ${sensitivity.swipeVelocityThreshold.toFixed(2)}
FACE_EXPRESSION_THRESHOLD = ${sensitivity.faceExpressionThreshold.toFixed(2)}
DEBOUNCE_SEC = ${(sensitivity.debounceMs / 1000).toFixed(3)}

STEER_LEFT_KEY = ${keyCodeToPynput(steerLeftKey)}
STEER_RIGHT_KEY = ${keyCodeToPynput(steerRightKey)}

BINDINGS = [
${bindingLines || '    {"scope": "ANY", "trigger": "OPEN_PALM", "action": "STOP", "key": None},'}
]

HAND_CONNECTIONS = [
    (0, 1), (1, 2), (2, 3), (3, 4),
    (0, 5), (5, 6), (6, 7), (7, 8),
    (5, 9), (9, 10), (10, 11), (11, 12),
    (9, 13), (13, 14), (14, 15), (15, 16),
    (13, 17), (17, 18), (18, 19), (19, 20), (0, 17),
]

POSE_CONNECTIONS = [
    (11, 12), (11, 13), (13, 15), (12, 14), (14, 16),
    (11, 23), (12, 24), (23, 24),
]


def ensure_model(url: str, filename: str) -> str:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    target = MODEL_DIR / filename
    if not target.exists():
        print(f"[Kinetix] Downloading MediaPipe Task model: {filename} ...")
        urllib.request.urlretrieve(url, target)
    return str(target)


class OneEuroFilter:
    """Velocity-adaptive One-Euro filter: silky smooth when steady, zero lag on fast flicks."""

    def __init__(self, min_cutoff=1.4, beta=1.8, d_cutoff=1.0):
        self.min_cutoff = min_cutoff
        self.beta = beta
        self.d_cutoff = d_cutoff
        self.x_prev = None
        self.dx_prev = 0.0

    def _alpha(self, dt, cutoff):
        tau = 1.0 / (2.0 * math.pi * max(0.05, cutoff))
        return 1.0 / (1.0 + tau / max(0.001, dt))

    def filter(self, x, dt):
        if self.x_prev is None or dt <= 0:
            self.x_prev = x
            return x
        a_d = self._alpha(dt, self.d_cutoff)
        dx = (x - self.x_prev) / dt
        edx = a_d * dx + (1.0 - a_d) * self.dx_prev
        self.dx_prev = edx
        cutoff = self.min_cutoff + self.beta * abs(edx)
        a = self._alpha(dt, cutoff)
        val = a * x + (1.0 - a) * self.x_prev
        self.x_prev = val
        return val


class ThreadedCamera:
    """Dedicated capture thread so MediaPipe Tasks always receives the freshest zero-lag frame."""

    def __init__(self, src=0, width=960, height=540):
        self.cap = cv2.VideoCapture(src)
        self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, width)
        self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, height)
        self.cap.set(cv2.CAP_PROP_FPS, 60)
        self.cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        self.ok, self.frame = self.cap.read()
        self.stopped = False
        self.lock = threading.Lock()
        self.thread = threading.Thread(target=self._loop, daemon=True)
        self.thread.start()

    def _loop(self):
        while not self.stopped:
            ok, frm = self.cap.read()
            if ok:
                with self.lock:
                    self.ok, self.frame = ok, frm
            else:
                time.sleep(0.002)

    def read(self):
        with self.lock:
            return self.ok, None if self.frame is None else self.frame.copy()

    def release(self):
        self.stopped = True
        self.thread.join(timeout=0.5)
        self.cap.release()


class OSInputManager:
    """Thread-safe zero-delay OS keyboard & smooth mouse driver."""

    def __init__(self):
        self.kb = KeyboardController()
        self.mouse = MouseController()
        self.held_keys = set()
        self.left_down = False
        self.right_down = False
        self.last_scroll = 0.0
        root = tk.Tk()
        self.screen_w = root.winfo_screenwidth()
        self.screen_h = root.winfo_screenheight()
        root.destroy()

    def move_cursor(self, norm_x, norm_y):
        px = int(max(0, min(self.screen_w - 1, norm_x * self.screen_w)))
        py = int(max(0, min(self.screen_h - 1, norm_y * self.screen_h)))
        self.mouse.position = (px, py)

    def sync_inputs(self, desired_keys, stop_all=False):
        if stop_all:
            desired_keys = set()
        want_left = "MOUSE_LEFT" in desired_keys
        want_right = "MOUSE_RIGHT" in desired_keys
        now = time.time()

        if "SCROLL_UP" in desired_keys and now - self.last_scroll > 0.08:
            self.mouse.scroll(0, 2)
            self.last_scroll = now
        elif "SCROLL_DOWN" in desired_keys and now - self.last_scroll > 0.08:
            self.mouse.scroll(0, -2)
            self.last_scroll = now

        if want_left and not self.left_down:
            self.mouse.press(Button.left)
            self.left_down = True
        elif not want_left and self.left_down:
            self.mouse.release(Button.left)
            self.left_down = False

        if want_right and not self.right_down:
            self.mouse.press(Button.right)
            self.right_down = True
        elif not want_right and self.right_down:
            self.mouse.release(Button.right)
            self.right_down = False

        kb_desired = {
            k for k in desired_keys
            if k is not None and not isinstance(k, str) or (isinstance(k, str) and len(k) == 1)
        }
        for k in list(self.held_keys - kb_desired):
            self.kb.release(k)
            self.held_keys.remove(k)
        for k in list(kb_desired - self.held_keys):
            self.kb.press(k)
            self.held_keys.add(k)

    def release_all(self):
        self.sync_inputs(set(), stop_all=True)


def dist2d(a, b):
    return math.hypot(a.x - b.x, a.y - b.y)


def classify_hand(lms, neural_name, neural_score, is_pinching):
    scale = max(0.035, dist2d(lms[0], lms[9]))
    pinch_d = dist2d(lms[4], lms[8]) / scale
    if not is_pinching and pinch_d < PINCH_THRESHOLD:
        is_pinching = True
    elif is_pinching and pinch_d > PINCH_THRESHOLD + 0.05:
        is_pinching = False

    if is_pinching:
        return "PINCH", is_pinching

    if neural_score >= 0.62:
        neural_map = {
            "Open_Palm": "OPEN_PALM",
            "Closed_Fist": "FIST",
            "Pointing_Up": "POINT",
            "Thumb_Up": "THUMBS_UP",
            "Thumb_Down": "THUMB_DOWN",
            "Victory": "VICTORY",
            "ILoveYou": "I_LOVE_YOU",
        }
        if neural_name in neural_map:
            return neural_map[neural_name], is_pinching

    wrist, pinky_mcp = lms[0], lms[17]
    thumb = dist2d(lms[4], pinky_mcp) > dist2d(lms[3], pinky_mcp) * 1.07
    idx = dist2d(lms[8], wrist) > dist2d(lms[6], wrist) * 1.11
    mid = dist2d(lms[12], wrist) > dist2d(lms[10], wrist) * 1.11
    rng = dist2d(lms[16], wrist) > dist2d(lms[14], wrist) * 1.11
    pnk = dist2d(lms[20], wrist) > dist2d(lms[18], wrist) * 1.11
    cnt = sum([idx, mid, rng, pnk])

    if cnt >= 4:
        return "OPEN_PALM", is_pinching
    if cnt == 0 and thumb and lms[4].y < lms[2].y - 0.018:
        return "THUMBS_UP", is_pinching
    if cnt == 0:
        return "FIST", is_pinching
    if idx and not (mid or rng or pnk):
        return "POINT", is_pinching
    return "NONE", is_pinching


def main():
    gesture_model = ensure_model(GESTURE_MODEL_URL, "gesture_recognizer.task")
    gesture_recognizer = mp_vision.GestureRecognizer.create_from_options(
        mp_vision.GestureRecognizerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=gesture_model),
            running_mode=mp_vision.RunningMode.VIDEO,
            num_hands=HAND_MODE,
            min_hand_detection_confidence=0.55,
            min_hand_presence_confidence=0.55,
            min_tracking_confidence=0.55,
        )
    )

    face_landmarker = None
    if ENABLE_FACE:
        face_model = ensure_model(FACE_MODEL_URL, "face_landmarker.task")
        face_landmarker = mp_vision.FaceLandmarker.create_from_options(
            mp_vision.FaceLandmarkerOptions(
                base_options=mp_python.BaseOptions(model_asset_path=face_model),
                running_mode=mp_vision.RunningMode.VIDEO,
                num_faces=1,
                output_face_blendshapes=True,
                min_face_detection_confidence=0.55,
                min_face_presence_confidence=0.55,
                min_tracking_confidence=0.55,
            )
        )

    pose_landmarker = None
    if ENABLE_POSE:
        pose_model = ensure_model(POSE_MODEL_URL, "pose_landmarker_lite.task")
        pose_landmarker = mp_vision.PoseLandmarker.create_from_options(
            mp_vision.PoseLandmarkerOptions(
                base_options=mp_python.BaseOptions(model_asset_path=pose_model),
                running_mode=mp_vision.RunningMode.VIDEO,
                num_poses=1,
            )
        )

    cam = ThreadedCamera(0)
    driver = OSInputManager()
    cur_x_filter = OneEuroFilter(min_cutoff=1.4, beta=2.2)
    cur_y_filter = OneEuroFilter(min_cutoff=1.4, beta=2.2)
    steer_filter = OneEuroFilter(min_cutoff=ONE_EURO_MIN_CUTOFF, beta=ONE_EURO_BETA)

    pinch_state = [False, False]
    prev_centers = [None, None]
    last_swipe_ts = [0.0, 0.0]
    last_frame_ts = time.perf_counter()
    start_ts = last_frame_ts

    print("[Kinetix] MediaPipe Tasks Controller ACTIVE. Press 'q' in preview window to quit.")

    try:
        while True:
            ok, frame = cam.read()
            if not ok or frame is None:
                continue

            now = time.perf_counter()
            dt = max(0.001, min(0.05, now - last_frame_ts))
            last_frame_ts = now
            ts_ms = int((now - start_ts) * 1000)

            frame = cv2.flip(frame, 1)
            h, w, _ = frame.shape
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)

            gest_res = gesture_recognizer.recognize_for_video(mp_image, ts_ms)
            hands_data = []
            if gest_res.hand_landmarks:
                for idx, lms in enumerate(gest_res.hand_landmarks[:HAND_MODE]):
                    cx = (lms[0].x + lms[9].x) * 0.5
                    cy = (lms[0].y + lms[9].y) * 0.5
                    top_g = gest_res.gestures[idx][0] if idx < len(gest_res.gestures) and gest_res.gestures[idx] else None
                    g_name = top_g.category_name if top_g else "None"
                    g_score = top_g.score if top_g else 0.0
                    hands_data.append((cx, cy, lms, g_name, g_score))
                hands_data.sort(key=lambda x: x[0])

            face_triggers = set()
            if face_landmarker is not None:
                f_res = face_landmarker.detect_for_video(mp_image, ts_ms)
                if f_res.face_blendshapes:
                    bs = {c.category_name: c.score for c in f_res.face_blendshapes[0]}
                    smile = (bs.get("mouthSmileLeft", 0) + bs.get("mouthSmileRight", 0)) * 0.5
                    jaw = bs.get("jawOpen", 0)
                    brow = (bs.get("browInnerUp", 0) + bs.get("browOuterUpLeft", 0) + bs.get("browOuterUpRight", 0)) / 3.0
                    blink_l = bs.get("eyeBlinkRight", 0)
                    blink_r = bs.get("eyeBlinkLeft", 0)
                    if smile > FACE_EXPRESSION_THRESHOLD:
                        face_triggers.add("SMILE")
                    if jaw > FACE_EXPRESSION_THRESHOLD:
                        face_triggers.add("MOUTH_OPEN")
                    if brow > FACE_EXPRESSION_THRESHOLD:
                        face_triggers.add("BROW_RAISE")
                    if blink_l > FACE_EXPRESSION_THRESHOLD + 0.08 and blink_r < FACE_EXPRESSION_THRESHOLD * 0.6:
                        face_triggers.add("WINK_LEFT")
                    if blink_r > FACE_EXPRESSION_THRESHOLD + 0.08 and blink_l < FACE_EXPRESSION_THRESHOLD * 0.6:
                        face_triggers.add("WINK_RIGHT")

            body_triggers = set()
            if pose_landmarker is not None:
                p_res = pose_landmarker.detect_for_video(mp_image, ts_ms)
                if p_res.pose_landmarks:
                    plms = p_res.pose_landmarks[0]
                    for a, b in POSE_CONNECTIONS:
                        cv2.line(frame, (int(plms[a].x * w), int(plms[a].y * h)), (int(plms[b].x * w), int(plms[b].y * h)), (196, 181, 253), 2)
                    ls, rs = plms[11], plms[12]
                    tilt = math.degrees(math.atan2(rs.y - ls.y, max(0.04, abs(rs.x - ls.x))))
                    if tilt < -8:
                        body_triggers.add("BODY_LEAN_LEFT")
                    elif tilt > 8:
                        body_triggers.add("BODY_LEAN_RIGHT")
                    if plms[15].y < ls.y - 0.08 and plms[16].y < rs.y - 0.08:
                        body_triggers.add("HANDS_UP")

            poses = []
            dynamics = []
            for idx, (cx, cy, lms, g_name, g_score) in enumerate(hands_data):
                pose, pinch_state[idx] = classify_hand(lms, g_name, g_score, pinch_state[idx])
                poses.append(pose)

                dyn = "NONE"
                if prev_centers[idx] is not None and (now - last_swipe_ts[idx]) >= DEBOUNCE_SEC:
                    dx = (cx - prev_centers[idx][0]) / dt
                    if dx > SWIPE_VELOCITY_THRESHOLD:
                        dyn = "SWIPE_RIGHT"
                        last_swipe_ts[idx] = now
                    elif dx < -SWIPE_VELOCITY_THRESHOLD:
                        dyn = "SWIPE_LEFT"
                        last_swipe_ts[idx] = now
                prev_centers[idx] = (cx, cy)
                dynamics.append(dyn)

                color = (94, 63, 244) if (PALM_STOP_DEFAULT and pose == "OPEN_PALM") else ((248, 189, 56) if idx == 0 else (36, 191, 251))
                for a, b in HAND_CONNECTIONS:
                    cv2.line(frame, (int(lms[a].x * w), int(lms[a].y * h)), (int(lms[b].x * w), int(lms[b].y * h)), color, 2)

            stopped = PALM_STOP_DEFAULT and ("OPEN_PALM" in poses)
            desired_keys = set()

            if not stopped:
                if ENABLE_CURSOR and len(hands_data) >= 1:
                    tip = hands_data[0][2][8]
                    mx = max(0.01, min(0.99, 0.5 + (tip.x - 0.5) * CURSOR_GAIN))
                    my = max(0.01, min(0.99, 0.5 + (tip.y - 0.5) * CURSOR_GAIN))
                    driver.move_cursor(cur_x_filter.filter(mx, dt), cur_y_filter.filter(my, dt))

                raw_angle = 0.0
                if HAND_MODE == 2 and len(hands_data) == 2:
                    p1, p2 = hands_data[0], hands_data[1]
                    raw_angle = math.degrees(math.atan2(p2[1] - p1[1], max(0.02, p2[0] - p1[0]))) * 1.45
                elif len(hands_data) >= 1:
                    raw_angle = (hands_data[0][0] - 0.5) * 160.0
                steer_deg = steer_filter.filter(raw_angle, dt)
                if steer_deg < -STEERING_DEADZONE_DEG and STEER_LEFT_KEY:
                    desired_keys.add(STEER_LEFT_KEY)
                elif steer_deg > STEERING_DEADZONE_DEG and STEER_RIGHT_KEY:
                    desired_keys.add(STEER_RIGHT_KEY)

                for b in BINDINGS:
                    if b["action"] == "STOP" or b["key"] is None:
                        continue
                    scope, trig = b["scope"], b["trigger"]
                    matched = False
                    if scope in ("FACE", "ANY") and trig in face_triggers:
                        matched = True
                    if not matched and scope in ("BODY", "ANY") and trig in body_triggers:
                        matched = True
                    if not matched and scope not in ("FACE", "BODY"):
                        for i in range(len(poses)):
                            if scope == "HAND_1" and i != 0:
                                continue
                            if scope == "HAND_2" and i != 1:
                                continue
                            if poses[i] == trig or dynamics[i] == trig:
                                matched = True
                                break
                    if matched:
                        desired_keys.add(b["key"])

            driver.sync_inputs(desired_keys, stop_all=stopped)

            status_text = "STOP (OPEN PALM)" if stopped else f"ACTIVE: {', '.join(poses) or 'READY'} | FPS: {int(1.0 / dt)}"
            cv2.putText(frame, status_text, (16, 32), cv2.FONT_HERSHEY_SIMPLEX, 0.72, (94, 63, 244) if stopped else (248, 189, 56), 2)
            cv2.imshow("Kinetix MediaPipe Tasks Controller (Press Q to Quit)", frame)
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break
    finally:
        driver.release_all()
        cam.release()
        gesture_recognizer.close()
        if face_landmarker is not None:
            face_landmarker.close()
        if pose_landmarker is not None:
            pose_landmarker.close()
        cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
`;
}
