# Technical Architecture & Verification Reference

This document expands on the engineering principles, acoustic mathematics, test-case matrix (Section 8 of the academic report), and future hardware roadmap behind [`firmware/smart_door/smart_door.ino`](../firmware/smart_door/smart_door.ino).

---

## 1. Non-Blocking Time-Division Multiplexing Loop

Classical `delay()`-driven Arduino loops suspend the ESP32 TCP/IP task, dropping the Blynk Cloud socket (`blynk.cloud:443 (TLS)`) and ignoring physical push-button transitions. Instead, `loop()` stays strictly non-blocking:

```cpp
void loop() {
  Blynk.run();   // Maintains TCP heartbeat & dispatches BLYNK_WRITE callbacks
  timer.run();   // Executes moveDoor() @ 25 Hz (40ms) and checkPhysicalButtons() @ 20 Hz (50ms)
}
```

- **`checkPhysicalButtons()` (`50 ms` period):** Polls `BTN_1_PIN` (GPIO 33) and `BTN_2_PIN` (GPIO 25) configured with `INPUT_PULLUP`. Falling edges (`HIGH -> LOW`) drive a contextual toggle only when `isManualMode == true`:
  1. Waiting for Reed confirmation → aborts locking and commands `targetPos = 90`
  2. Closed (`currentPos == 0 && targetPos == 0`) → opens (`targetPos = 90`)
  3. Open (`currentPos == 90 && targetPos == 90`) → closes (`targetPos = 0`)
  4. In motion (`!isPaused`) → pauses immediately (`isPaused = true`, `V4 = #0000FF`)
  5. Paused (`isPaused`) → reverses direction (`targetPos = (targetPos == 90) ? 0 : 90`)
- **`moveDoor()` (`40 ms` period):** Samples the HC-SR04 proximity sensor, checks pause/Reed states, steps `currentPos` by `±2°` (~1.8 s full `0° ↔ 90°` sweep), and drives `usaServo.write(currentPos)`.

---

## 2. HC-SR04 Acoustic Time-of-Flight Physics

Each `40 ms` control cycle performs a timed ultrasonic range measurement:

1. **Excitation Burst:** Pulling `TRIG_PIN` LOW (`2 µs`), HIGH (`10 µs`), LOW emits an 8-cycle `40 kHz` acoustic wave train.
2. **Bounded Echo Capture:** `long duration = pulseIn(ECHO_PIN, HIGH, 30000);` caps measurement wait at `30 ms` (`~510 cm` maximum round-trip window) so open space never stalls the controller.
3. **Speed-of-Sound Conversion:** At `~20 °C`, acoustic velocity in dry air is `v ≈ 343 m/s = 0.0343 cm/µs`. Because `duration` measures round-trip time (transmitter → target → receiver):

$$d = \frac{t_{\text{echo}} \cdot 0.034}{2}$$

4. **Timeout Sentinel Guard (`duration == 0 → 999 cm`):** Applying `(duration == 0) ? 999 : duration * 0.034 / 2` guarantees an out-of-range hallway returns `999 cm` rather than `0 cm`, which would otherwise trigger an erroneous `distance < 5` Emergency Stop.
5. **Geometric Blind-Zone Guard (`currentPos > 30°`):** Below `30°` door opening, the swinging wood leaf sits physically close to the sensor housing; gating E-Stop checks by `currentPos > 30` allows clean entry into the strike frame without false ultrasonic trips. This is an intentional v1 prototype trade-off—leaving the `0°–30°` jamb pinch zone unmonitored by sonar—whose full-sweep replacement is detailed in [Section 4](#4-hardware-roadmap-section-11).

---

## 3. Verification Test Matrix (Section 8)

| Scenario | Precondition | Input Stimulus | Observed State Transition | Telemetry / Alert Output |
| :--- | :--- | :--- | :--- | :--- |
| **1. Authority Switching** | Booted in Manual (`V6 = 2`) | Select `V6 = 1` in Blynk Dropdown | `isManualMode = false`, physical buttons ignored | `[Xs] AUTO MODE ENABLED`, LED Cyan `#00FFFF` |
| **2. Nominal Open/Close** | Auto Mode, path clear, Reed OK | `V0 = 1` then `V1 = 1` | Bolt retracts (`800 ms`) → opens `90°` → closes `0°` → Reed `LOW` (`500 ms`) → bolt locks `90°` | `#FFA500` → `#00FF00` → `#FFFF00` → `#FF0000` |
| **3. Ultrasonic E-Stop** | Opening past `30°` | Hand / object at `< 5 cm` | Immediate `return;` holds servo angle until clear | `#0000FF`, event `obstacol_detectat` pushed once |
| **4. Reed Failure Watchdog** | Closing at `0°`, magnet absent | Frame blocked > `5000 ms` | Deadbolt stays retracted (`0°`) to avoid jamb collision | `ERROR: Door misaligned with frame!`, event `detectare_magnet` |

All transitions are covered programmatically in [`tests/test_fsm_logic.py`](../tests/test_fsm_logic.py) and interactively in the [Browser Digital Twin](index.html).

---

## 4. Hardware Roadmap (Section 11)

- **Full-Sweep Anti-Pinch Safety (`0°–90°`):** Replace the single-cone HC-SR04 with a **multi-zone ToF array (`VL53L5CX`)** or **doorway camera + edge ML obstacle detection** that dynamically masks out the door leaf using the known `currentPos` angle while detecting any person/object anywhere in the swing arc (a single 1D IR break-beam only protects one line across the jamb). Pair with **motor current-sensing anti-pinch** as a hardware backup.
- **Custom 2-Layer PCB:** Replace Dupont wiring and hand-soldered headers with screw terminals, integrated `5V` buck converter, and onboard flyback suppression for dual actuators.
- **Biometric / Vision Tier (ESP32-CAM):** Add local facial verification over LAN or TLS webhook authorization alongside RFID/NFC fallback.
- **Autonomous Backup Power:** Integrate a `2S Li-Po` pack with TP4056 / BMS + solar trickle charge so lock actuation remains operational during mains outages.
