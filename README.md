<div align="center">
  <h1>🖐️ HandTracking Module</h1>
  <p><b>Real-time 21-landmark hand pose estimation and gesture controller using OpenCV & MediaPipe.</b></p>
</div>

---

### 📌 Overview
A modular Python computer vision pipeline that detects hand landmarks in real time via a standard webcam and maps finger positions/gestures into keyboard or arcade game inputs.

### ✨ Key Features
- **21-Point Landmark Detection:** High-FPS skeletal hand tracking with customizable detection/tracking confidence thresholds.
- **Reusable OOP Module:** Clean `HandDetector` class ready to import into any vision or gaming project.
- **Gesture-to-Control Mapping:** Translates finger states (pinch, open palm, directional tilt) into low-latency actions.

### 🚀 Installation & Usage
```bash
git clone https://github.com/abdulvaris315-commits/HandTracking-Module.git
cd HandTracking-Module
pip install opencv-python mediapipe
python main.py
```
