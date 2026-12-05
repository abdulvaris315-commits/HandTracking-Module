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

export const PIP_INSTALL_CMD = 'pip install opencv-python mediapipe pynput';

export function generateWindowsInstallerBat(): string {
  return `@echo off
title Kinetix Vision Controller Installer
echo ====================================================
echo   Installing Kinetix OS Cursor ^& Game Controller
echo ====================================================
python --version >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Python 3.9+ not found. Install from https://www.python.org/downloads/
  pause
  exit /b 1
)
echo Installing required packages (opencv-python, mediapipe, pynput)...
pip install --upgrade opencv-python mediapipe pynput
if errorlevel 1 (
  echo [ERROR] Package installation failed.
  pause
  exit /b 1
)
echo.
echo Installation complete! Starting Kinetix Controller...
echo Keep kinetix_controller.py in the same folder as this script.
python "%~dp0kinetix_controller.py"
pause
`;
}

export function generateMacLinuxInstallerSh(): string {
  return `#!/usr/bin/env bash
set -e
echo "===================================================="
echo "  Installing Kinetix OS Cursor & Game Controller"
echo "===================================================="
if ! command -v python3 >/dev/null 2>&1; then
  echo "[ERROR] python3 is required. Please install Python 3.9+."
  exit 1
fi
python3 -m pip install --upgrade opencv-python mediapipe pynput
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
  const usesCursor = enabledBindings.some(
    (b) =>
      b.action === 'CURSOR_MOVE' ||
      b.action === 'MOUSE_LEFT' ||
      b.action === 'MOUSE_RIGHT' ||
      b.key === 'CURSOR_MOVE' ||
      b.key === 'MOUSE_LEFT'
  );

  return `"""
Kinetix Vision Controller - Zero-Delay OS Mouse Cursor & PC Game Bridge
Profile: ${name} (Preset: ${gamePreset})
Mode: ${handMode}-Hand + Face Mesh | Open Palm = STOP: ${palmStopDefault ? 'ON' : 'OFF'}
Install: ${PIP_INSTALL_CMD}
"""

import math
import threading
import time
import tkinter as tk
import cv2
import mediapipe as mp
from pynput.keyboard import Controller as KeyboardController, Key
from pynput.mouse import Button, Controller as MouseController

# === Synced Profile & Zero-Delay Calibration Constants ===
HAND_MODE = ${handMode}
ENABLE_FACE = ${usesFace ? 'True' : 'False'}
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

HAND_CONNECTIONS = mp.solutions.hands.HAND_CONNECTIONS


class OneEuroFilter:
    """Velocity-adaptive filter: butter-smooth when steady, zero lag on fast flicks."""

    def __init__(self, min_cutoff=1.4, beta=1.8, d_cutoff=1.0):
        self.min_cutoff = min_cutoff
        self.beta = beta
        self.d_cutoff = d_cutoff
        self.prev_x = None
        self.prev_dx = 0.0

    @staticmethod
    def _alpha(dt, cutoff):
        tau = 1.0 / (2.0 * math.pi * max(0.05, cutoff))
        return 1.0 / (1.0 + tau / max(1e-3, dt))

    def filter(self, x, dt):
        if self.prev_x is None or dt <= 0:
            self.prev_x = x
            self.prev_dx = 0.0
            return x
        a_d = self._alpha(dt, self.d_cutoff)
        dx = (x - self.prev_x) / dt
        edx = a_d * dx + (1.0 - a_d) * self.prev_dx
        self.prev_dx = edx
        cutoff = self.min_cutoff + self.beta * abs(edx)
        a = self._alpha(dt, cutoff)
        out = a * x + (1.0 - a) * self.prev_x
        self.prev_x = out
        return out


class ThreadedCamera:
    """Reads webcam frames on a dedicated background thread for minimal latency."""

    def __init__(self, index=0):
        self.cap = cv2.VideoCapture(index)
        self.cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 360)
        self.cap.set(cv2.CAP_PROP_FPS, 60)
        self.ok, self.frame = self.cap.read()
        self.lock = threading.Lock()
        self.running = True
        self.thread = threading.Thread(target=self._loop, daemon=True)
        self.thread.start()

    def _loop(self):
        while self.running:
            ok, frame = self.cap.read()
            if ok:
                with self.lock:
                    self.ok, self.frame = ok, frame
            else:
                time.sleep(0.005)

    def read(self):
        with self.lock:
            return self.ok, None if self.frame is None else self.frame.copy()

    def release(self):
        self.running = False
        self.thread.join(timeout=0.5)
        self.cap.release()


class OSInputManager:
    """Dispatches zero-delay keyboard & smooth OS mouse inputs with clean release on STOP/exit."""

    def __init__(self):
        self.kb = KeyboardController()
        self.mouse = MouseController()
        self.held_keys = set()
        self.left_down = False
        self.right_down = False
        self.last_scroll_ts = 0.0

        root = tk.Tk()
        root.withdraw()
        self.screen_w = root.winfo_screenwidth()
        self.screen_h = root.winfo_screenheight()
        root.destroy()

        self.cx_filter = OneEuroFilter(min_cutoff=1.3, beta=2.4)
        self.cy_filter = OneEuroFilter(min_cutoff=1.3, beta=2.4)

    def move_cursor_smooth(self, norm_x, norm_y, dt):
        mx = max(0.0, min(1.0, 0.5 + (norm_x - 0.5) * CURSOR_GAIN))
        my = max(0.0, min(1.0, 0.5 + (norm_y - 0.5) * CURSOR_GAIN))
        sx = self.cx_filter.filter(mx, dt) * self.screen_w
        sy = self.cy_filter.filter(my, dt) * self.screen_h
        self.mouse.position = (int(sx), int(sy))

    def sync(self, desired_keys, want_left, want_right, scroll_dir, now):
        desired = set(k for k in desired_keys if k is not None)
        for key in list(self.held_keys - desired):
            self.kb.release(key)
            self.held_keys.discard(key)
        for key in list(desired - self.held_keys):
            self.kb.press(key)
            self.held_keys.add(key)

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

        if scroll_dir != 0 and now - self.last_scroll_ts > 0.08:
            self.mouse.scroll(0, scroll_dir)
            self.last_scroll_ts = now

    def release_all(self):
        for key in list(self.held_keys):
            try:
                self.kb.release(key)
            except Exception:
                pass
        self.held_keys.clear()
        if self.left_down:
            self.mouse.release(Button.left)
            self.left_down = False
        if self.right_down:
            self.mouse.release(Button.right)
            self.right_down = False


class HandTrackerState:
    def __init__(self):
        self.fx = [OneEuroFilter(ONE_EURO_MIN_CUTOFF, ONE_EURO_BETA) for _ in range(21)]
        self.fy = [OneEuroFilter(ONE_EURO_MIN_CUTOFF, ONE_EURO_BETA) for _ in range(21)]
        self.prev_center = None
        self.prev_scale = None
        self.prev_time = None
        self.last_dynamic_ts = 0.0
        self.active_dynamic = "NONE"
        self.is_pinching = False

    def update(self, raw_lms, now, dt):
        raw = [(lm.x, lm.y) for lm in raw_lms]
        smoothed = [(self.fx[i].filter(raw[i][0], dt), self.fy[i].filter(raw[i][1], dt)) for i in range(21)]

        wrist = raw[0]
        mid_mcp = raw[9]
        palm_scale = max(1e-4, math.hypot(mid_mcp[0] - wrist[0], mid_mcp[1] - wrist[1]))
        cx = (wrist[0] + mid_mcp[0]) * 0.5
        cy = (wrist[1] + mid_mcp[1]) * 0.5

        dx = dscale = 0.0
        if self.prev_center is not None and self.prev_time is not None:
            step = max(1e-3, now - self.prev_time)
            dx = (cx - self.prev_center[0]) / step
            dscale = (palm_scale - (self.prev_scale or palm_scale)) / step

        self.prev_center = (cx, cy)
        self.prev_scale = palm_scale
        self.prev_time = now

        if now - self.last_dynamic_ts >= DEBOUNCE_SEC:
            if dx > SWIPE_VELOCITY_THRESHOLD:
                self.active_dynamic = "SWIPE_RIGHT"
                self.last_dynamic_ts = now
            elif dx < -SWIPE_VELOCITY_THRESHOLD:
                self.active_dynamic = "SWIPE_LEFT"
                self.last_dynamic_ts = now
            elif dscale > SWIPE_VELOCITY_THRESHOLD * 0.30:
                self.active_dynamic = "PUSH_FORWARD"
                self.last_dynamic_ts = now
            elif dscale < -SWIPE_VELOCITY_THRESHOLD * 0.30:
                self.active_dynamic = "PULL_BACK"
                self.last_dynamic_ts = now
            elif now - self.last_dynamic_ts > DEBOUNCE_SEC * 1.3:
                self.active_dynamic = "NONE"

        pinch = dist2d(raw[4], raw[8]) / palm_scale
        if not self.is_pinching and pinch < PINCH_THRESHOLD:
            self.is_pinching = True
        elif self.is_pinching and pinch > PINCH_THRESHOLD + 0.05:
            self.is_pinching = False

        pose = classify_pose(raw, self.is_pinching)
        return {
            "smoothed": smoothed,
            "center": (cx, cy),
            "index_tip": smoothed[8],
            "pose": pose,
            "dynamic": self.active_dynamic,
        }


def dist2d(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def classify_pose(lms, is_pinching):
    if is_pinching:
        return "PINCH"
    wrist = lms[0]
    index_ext = dist2d(lms[8], wrist) > dist2d(lms[6], wrist) * 1.11
    middle_ext = dist2d(lms[12], wrist) > dist2d(lms[10], wrist) * 1.11
    ring_ext = dist2d(lms[16], wrist) > dist2d(lms[14], wrist) * 1.11
    pinky_ext = dist2d(lms[20], wrist) > dist2d(lms[18], wrist) * 1.11
    thumb_ext = dist2d(lms[4], lms[17]) > dist2d(lms[3], lms[17]) * 1.07

    ext_count = sum([index_ext, middle_ext, ring_ext, pinky_ext])
    if ext_count >= 4:
        return "OPEN_PALM"
    if ext_count == 0 and thumb_ext and lms[4][1] < lms[2][1] - 0.015:
        return "THUMBS_UP"
    if ext_count == 0:
        return "FIST"
    if index_ext and not middle_ext and not ring_ext and not pinky_ext:
        return "POINT"
    return "NONE"


def classify_face_expressions(face_lms):
    pts = [(lm.x, lm.y) for lm in face_lms]
    eye_dist = max(1e-4, dist2d(pts[33], pts[263]))
    mouth_open = dist2d(pts[13], pts[14]) / eye_dist
    mouth_width = dist2d(pts[61], pts[291]) / eye_dist
    left_ear = dist2d(pts[159], pts[145]) / max(1e-4, dist2d(pts[33], pts[133]))
    right_ear = dist2d(pts[386], pts[374]) / max(1e-4, dist2d(pts[362], pts[263]))
    brow_lift = ((pts[159][1] - pts[105][1]) + (pts[386][1] - pts[334][1])) * 0.5 / eye_dist
    head_roll = math.degrees(math.atan2(pts[263][1] - pts[33][1], max(1e-4, pts[263][0] - pts[33][0])))

    triggers = set()
    t = FACE_EXPRESSION_THRESHOLD
    blink_l = left_ear < (0.21 + (0.5 - t) * 0.08)
    blink_r = right_ear < (0.21 + (0.5 - t) * 0.08)

    if blink_l and blink_r:
        triggers.add("BLINK_BOTH")
    elif blink_l:
        triggers.add("WINK_LEFT")
    elif blink_r:
        triggers.add("WINK_RIGHT")
    if mouth_open > 0.20 + t * 0.16:
        triggers.add("MOUTH_OPEN")
    if mouth_width > 0.64 + t * 0.14:
        triggers.add("SMILE")
    if brow_lift > 0.24 + t * 0.08:
        triggers.add("BROW_RAISE")
    if "BROW_RAISE" in triggers and "MOUTH_OPEN" in triggers:
        triggers.add("SURPRISED")
    if head_roll < -14.0:
        triggers.add("HEAD_TILT_LEFT")
    elif head_roll > 14.0:
        triggers.add("HEAD_TILT_RIGHT")
    return triggers


def compute_steering_deg(hands_data, calibrated_offset):
    if HAND_MODE == 2 and len(hands_data) >= 2:
        ordered = sorted(hands_data[:2], key=lambda h: h["center"][0])
        left_pt, right_pt = ordered[0]["center"], ordered[1]["center"]
        raw_deg = math.degrees(math.atan2(right_pt[1] - left_pt[1], max(1e-4, right_pt[0] - left_pt[0])))
        return max(-90.0, min(90.0, raw_deg * 1.45 - calibrated_offset))
    if len(hands_data) >= 1:
        return max(-90.0, min(90.0, (hands_data[0]["center"][0] - 0.5) * 180.0 - calibrated_offset))
    return 0.0


def main():
    cam = ThreadedCamera(0)
    hands_model = mp.solutions.hands.Hands(
        static_image_mode=False,
        max_num_hands=HAND_MODE,
        model_complexity=0,
        min_detection_confidence=0.55,
        min_tracking_confidence=0.55,
    )
    face_model = (
        mp.solutions.face_mesh.FaceMesh(
            static_image_mode=False,
            max_num_faces=1,
            refine_landmarks=True,
            min_detection_confidence=0.55,
            min_tracking_confidence=0.55,
        )
        if ENABLE_FACE
        else None
    )

    states = [HandTrackerState(), HandTrackerState()]
    io = OSInputManager()
    calibrated_offset = 0.0
    prev_ts = time.perf_counter()

    print(f"Kinetix running: ${name} | Open Palm = STOP ({PALM_STOP_DEFAULT}). Press 'c' to calibrate, 'q'/ESC to quit.")

    try:
        while True:
            ok, frame = cam.read()
            if not ok or frame is None:
                continue

            now = time.perf_counter()
            dt = max(1e-3, now - prev_ts)
            fps = 1.0 / dt
            prev_ts = now

            frame = cv2.flip(frame, 1)
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            hand_res = hands_model.process(rgb)
            face_res = face_model.process(rgb) if face_model else None
            h, w, _ = frame.shape

            hands_data = []
            if hand_res.multi_hand_landmarks:
                for idx, lm_list in enumerate(hand_res.multi_hand_landmarks[:HAND_MODE]):
                    data = states[idx].update(lm_list.landmark, now, dt)
                    data["id"] = idx + 1
                    hands_data.append(data)

                    color = (248, 189, 56) if idx == 0 else (36, 191, 251)
                    for a, b in HAND_CONNECTIONS:
                        pa, pb = data["smoothed"][a], data["smoothed"][b]
                        cv2.line(frame, (int(pa[0] * w), int(pa[1] * h)), (int(pb[0] * w), int(pb[1] * h)), color, 2)

            face_triggers = set()
            if face_res and face_res.multi_face_landmarks:
                flms = face_res.multi_face_landmarks[0].landmark
                face_triggers = classify_face_expressions(flms)

            # Universal Open Palm STOP override
            stopped = PALM_STOP_DEFAULT and any(hd["pose"] == "OPEN_PALM" for hd in hands_data)
            if not stopped:
                for rule in BINDINGS:
                    if rule["action"] == "STOP":
                        trig = rule["trigger"]
                        if any(hd["pose"] == trig or hd["dynamic"] == trig for hd in hands_data) or trig in face_triggers:
                            stopped = True
                            break

            if stopped:
                io.release_all()
                status_text = "STOPPED (OPEN PALM)"
            else:
                steer_deg = compute_steering_deg(hands_data, calibrated_offset)
                desired_keys = []
                want_left = False
                want_right = False
                scroll_dir = 0

                if steer_deg < -STEERING_DEADZONE_DEG and STEER_LEFT_KEY:
                    desired_keys.append(STEER_LEFT_KEY)
                elif steer_deg > STEERING_DEADZONE_DEG and STEER_RIGHT_KEY:
                    desired_keys.append(STEER_RIGHT_KEY)

                if ENABLE_CURSOR and hands_data:
                    tip = hands_data[0]["index_tip"]
                    io.move_cursor_smooth(tip[0], tip[1], dt)

                for rule in BINDINGS:
                    if rule["action"] == "STOP":
                        continue
                    scope = rule["scope"]
                    trigger = rule["trigger"]
                    matched = False
                    if scope in ("FACE", "ANY") and trigger in face_triggers:
                        matched = True
                    if not matched and scope != "FACE":
                        for hd in hands_data:
                            if scope == "HAND_1" and hd["id"] != 1:
                                continue
                            if scope == "HAND_2" and hd["id"] != 2:
                                continue
                            if hd["pose"] == trigger or hd["dynamic"] == trigger:
                                matched = True
                                break
                    if matched:
                        k = rule["key"]
                        if k == "MOUSE_LEFT" or rule["action"] == "MOUSE_LEFT":
                            want_left = True
                        elif k == "MOUSE_RIGHT" or rule["action"] == "MOUSE_RIGHT":
                            want_right = True
                        elif k == "SCROLL_UP" or rule["action"] == "SCROLL_UP":
                            scroll_dir = 2
                        elif k == "SCROLL_DOWN" or rule["action"] == "SCROLL_DOWN":
                            scroll_dir = -2
                        elif k not in (None, "CURSOR_MOVE"):
                            desired_keys.append(k)

                io.sync(desired_keys, want_left, want_right, scroll_dir, now)
                status_text = f"FPS:{fps:4.1f} STEER:{steer_deg:+5.1f}deg"

            cv2.putText(frame, status_text, (14, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (240, 248, 255), 2)
            cv2.imshow("Kinetix Vision Controller", frame)

            key_code = cv2.waitKey(1) & 0xFF
            if key_code in (ord("q"), 27):
                break
            if key_code == ord("c") and hands_data:
                calibrated_offset += compute_steering_deg(hands_data, calibrated_offset)
    finally:
        io.release_all()
        hands_model.close()
        if face_model:
            face_model.close()
        cam.release()
        cv2.destroyAllWindows()
        print("Released all held keys/mouse buttons cleanly.")


if __name__ == "__main__":
    main()
`;
}
