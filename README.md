# ESP32 Smart Access Control System

[![Firmware](https://img.shields.io/badge/ESP32--WROOM--32-C%2B%2B%20%2F%20Arduino-00979D?style=flat-square&logo=espressif&logoColor=white)](firmware/smart_door/smart_door.ino)
[![PlatformIO](https://img.shields.io/badge/PlatformIO-Ready-FF7F00?style=flat-square&logo=platformio&logoColor=white)](platformio.ini)
[![IoT Cloud](https://img.shields.io/badge/Blynk%20IoT-Cloud%20%26%20Push%20Alerts-23C48E?style=flat-square)](assets/blynk/blynk_mobile_states.png)
[![Simulation](https://img.shields.io/badge/Wokwi-Circuit%20%2B%20Web%20Digital%20Twin-818CF8?style=flat-square)](simulation/diagram.json)
[![Video Demo](https://img.shields.io/badge/YouTube-Hardware%20Demo-FF0000?style=flat-square&logo=youtube&logoColor=white)](https://youtu.be/lDirZNGx7kE)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE)

> **Non-blocking dual-servo electromechanical door controller** built on **ESP32 DevKit V1** with physical deadbolt interlocking, **closed-loop magnetic frame alignment (LM393 Reed)**, **real-time ultrasonic obstacle E-Stop (HC-SR04)**, custom soldered power distribution bus-bars, and **Blynk IoT** telemetry & push notifications.

Developed for the *Electric Machines and Actuators* course at **University Politehnica of Bucharest — Faculty of Automatic Control and Computers (Group 321AB, 2025–2026)**.

---

## Hardware Demo & Interactive Digital Twin

[![Watch Full Hardware Demo on YouTube](assets/blynk/youtube_demo_card.jpg)](https://youtu.be/lDirZNGx7kE)

> **Interactive Browser Simulator ([Hosted Digital Twin](https://adcezar.github.io/ESP32-Smart-Access-Control/) | [`docs/index.html`](docs/index.html)):**
> Want to inspect the exact firmware behavior without flashing an ESP32? Open the browser-native **Digital Twin Workbench** featuring a top-down CAD door simulation, draggable HC-SR04 obstacle block (triggering the `< 5 cm` E-Stop past the `30°` blind zone), Reed frame-jam watchdog test (`5s` timeout), dynamic `5.1V / 2.4A` power-bus draw estimation, a live **Blynk Mobile App replica (`V0–V6`)**, and a `115200 baud` Serial Monitor. *(Hosted via GitHub Pages alongside native [`simulation/diagram.json`](simulation/diagram.json) for Wokwi.)*

---

## Table of Contents

- [System Architecture](#system-architecture)
- [Finite State Machine & Safety Interlocks](#finite-state-machine--safety-interlocks)
- [Hardware GPIO Pinout](#hardware-gpio-pinout)
- [Blynk IoT Cloud & Virtual Pin Mapping](#blynk-iot-cloud--virtual-pin-mapping)
- [Engineering Analysis: Actuators, Power Budget & BOM](#engineering-analysis-actuators-power-budget--bom)
- [Hardware Build, Wokwi & Blynk Gallery](#hardware-build-wokwi--blynk-gallery)
- [Real-World Hardware Debugging Lessons](#real-world-hardware-debugging-lessons)
- [Setup, Flashing & Local Testing](#setup-flashing--local-testing)
- [Team & Contributions](#team--contributions)

---

## System Architecture

Instead of relying on single-loop blocking `delay()` sequences—which drop Wi-Fi keepalive heartbeats and freeze sensor polling—the firmware schedules deterministic `BlynkTimer` tasks inside `loop()` (`Blynk.run(); timer.run();`) while separating high-current actuator power from microcontroller logic:

```mermaid
flowchart LR
    PWR["5.1V / 2.4A Power Bank\n+ Soldered 10-Pin Copper Bus-Bars"] -->|5V High-Current Rail| SERVO1["SG90 Door Actuator\nGPIO 18 (50Hz PWM)"]
    PWR -->|5V High-Current Rail| SERVO2["SG90 Deadbolt Lock\nGPIO 19 (50Hz PWM)"]
    PWR -->|VIN 5V| ESP["ESP32 DevKit V1\nDual-Core @ 3.3V Logic"]

    ESP -->|Dedicated 3.3V Rail| HCSR["HC-SR04 Ultrasonic\nTRIG 26 / ECHO 27"]
    ESP -->|Dedicated 3.3V Rail| REED["LM393 Reed Switch\nGPIO 32 (Active LOW)"]
    BTN["Interior GPIO 33\nExterior GPIO 25\n(INPUT_PULLUP)"] -->|Falling Edge| ESP

    HCSR -->|Time-of-Flight cm| ESP
    REED -->|Closed-Loop Lock Check| ESP
    ESP <-->|Wi-Fi / blynk.cloud:443 (TLS)| BLYNK["Blynk IoT Cloud\nV0-V6 + Push Events"]
```

| Architectural Diagram | Wiring Schematic (Design Phase) |
| :---: | :---: |
| ![System Block Diagram](assets/diagrams/block_diagram.png) | ![Circuit Wiring Schematic](assets/diagrams/wiring_schematic.png) |

> **Hardware Evolution Note (Design vs. Final Prototype):** The initial schematic included a 4-channel bidirectional Logic Level Converter (`5V ↔ 3.3V`) for sensor interfacing. During physical integration, systematic bench probing isolated a faulty converter IC causing intermittent signal drops; the final enclosure eliminates the faulty breakout and feeds the ultrasonic & LM393 Reed modules from a clean **dedicated 3.3V bus-bar rail** sourced off the ESP32 regulator while isolating both SG90 actuators on the external **5.1V / 2.4A soldered bus-bar**.

---

## Finite State Machine & Safety Interlocks

The controller continuously evaluates `currentPos` vs. `targetPos` every **`40 ms`** (`moveDoor()`) while sampling both physical buttons every **`50 ms`** (`checkPhysicalButtons()`):

```mermaid
stateDiagram-v2
    [*] --> BootSelfCheck: Power-On / Reset
    BootSelfCheck --> ClosedLocked: Reed == LOW (Retract 1s -> 0 deg -> Bolt 90 deg)
    BootSelfCheck --> OpenUnlocked: Reed == HIGH (Safe open to 90 deg)

    ClosedLocked --> BoltRetract: Open Cmd (V0 Auto OR Button Manual)
    BoltRetract --> Opening: Deadbolt -> 0 deg + 800ms settle
    Opening --> UltrasonicEStop: currentPos > 30 deg AND 0 < d < 5 cm
    UltrasonicEStop --> Opening: Obstacle cleared (>= 5 cm or 999 cm)
    Opening --> Paused: Pause Cmd (V2 Auto OR Mid-swing Button)
    Paused --> Opening: Reverse / Resume
    Paused --> Closing: Reverse / Resume
    Opening --> OpenUnlocked: currentPos == 90 deg (V4 Green)

    OpenUnlocked --> Closing: Close Cmd (V1 Auto OR Button Manual)
    Closing --> WaitMagnet: currentPos == 0 deg (Start 5000ms timer)
    WaitMagnet --> ClosedLocked: Reed == LOW -> 500ms -> Deadbolt 90 deg (Red)
    WaitMagnet --> AlignmentFault: millis() - start > 5000ms (Log detectare_magnet)
    WaitMagnet --> Opening: Manual button OR V0 Auto abort
```

### Core Algorithmic Safety Guarantees

1. **Mechanical Deadbolt Interlock:** Opening commands never step `usaServo` until `servoZavor` retracts to `0°` and settles (`800 ms`), preventing plastic gear stripping against the strike plate.
2. **Ultrasonic Blind-Zone & Timeout Sentinel:** Echo pulses use a non-blocking `30,000 µs` hardware timeout (`pulseIn(ECHO_PIN, HIGH, 30000)`). A zero duration maps explicitly to `999 cm`—avoiding false `0 cm` E-Stops in open hallways—while readings are gated by `currentPos > 30°` so door frame reflections near closing never halt latching.
3. **Closed-Loop Reed Verification & `5s` Watchdog:** Reaching `0°` arms `isWaitingForMagnet` without lowering the bolt blindly. Only when `MAGNET_PIN == LOW` confirms physical seating against the frame does the deadbolt lock (`500 ms` settle). If obstructed past `5000 ms`, locking aborts and `detectare_magnet` pushes an alert (guarded by `notificationSent` to avoid network flooding).
4. **Strict Auto / Manual Authority Isolation:** In Manual Mode (`V6 = 2`, boot default), cloud buttons (`V0/V1/V2`) are rejected while unified interior/exterior switches execute context actions (*Closed → Open*, *Open → Close*, *Moving → Pause*, *Paused → Reverse*, *Awaiting Magnet → Abort & Reopen*). Switching to Auto Mode (`V6 = 1`) reverses authority.

*For acoustic physics derivations ($d = \frac{t \cdot 0.034}{2}$), scenario test-case matrices, and future roadmap (ToF/ML full-sweep anti-pinch, custom PCB, ESP32-CAM, solar Li-Po), see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).*

---

## Hardware GPIO Pinout

| Subsystem / Signal | Module / Component | ESP32 GPIO | Direction / Mode | Electrical Note |
| :--- | :--- | :---: | :--- | :--- |
| **Door Actuator** | Micro Servo SG90 #1 | `GPIO 18` | PWM Output (`50 Hz`) | `500–2500 µs` pulse, `ESP32PWM` Timer `0`, `5.1V` rail |
| **Deadbolt Actuator** | Micro Servo SG90 #2 | `GPIO 19` | PWM Output (`50 Hz`) | `500–2500 µs` pulse, `ESP32PWM` Timer `1`, `5.1V` rail |
| **Ultrasonic Trigger** | HC-SR04 `TRIG` | `GPIO 26` | Digital Output | `10 µs` HIGH excitation burst (40 kHz x8) |
| **Ultrasonic Echo** | HC-SR04 `ECHO` | `GPIO 27` | Digital Input | `30 ms` `pulseIn()` timeout (`duration == 0 → 999 cm`) |
| **Frame Alignment Sensor** | LM393 Reed Switch | `GPIO 32` | Digital Input (`INPUT`) | Push-pull comparator module, **Active `LOW`**, `3.3V` rail |
| **Interior Push-Button** | Tactile Switch #1 | `GPIO 33` | `INPUT_PULLUP` | Active `LOW` to GND, falling-edge debounced at `50 ms` |
| **Exterior Push-Button** | Tactile Switch #2 | `GPIO 25` | `INPUT_PULLUP` | Active `LOW` to GND, unified with Interior button |

---

## Blynk IoT Cloud & Virtual Pin Mapping

| Virtual Pin / Event | Widget Type | Data Type / Color | Responsibility |
| :--- | :--- | :--- | :--- |
| **`V0`** | Push Button | Binary `1` | Open Door (`targetPos = 90`, Auto Mode only) |
| **`V1`** | Push Button | Binary `1` | Close Door (`targetPos = 0`, Auto Mode only) |
| **`V2`** | Push Button | Binary `1` | Toggle Pause / Resume (`isPaused = !isPaused`, Auto Mode only) |
| **`V3`** | Terminal | String (`[Xs] ...`) | Real-time chronological state & fault audit log |
| **`V4`** | Status LED | Hex Color (`255` brightness) | Cyan `#00FFFF` Auto • Purple `#800080` Manual • Orange `#FFA500` Moving • Green `#00FF00` Open • Yellow `#FFFF00` Latching • Red `#FF0000` Locked • Blue `#0000FF` Pause/Alert |
| **`V6`** | Menu Dropdown | Int (`1` Auto / `2` Manual) | Authoritative mode selector (boot syncs to `2 = Manual`) |
| `obstacol_detectat` | Push + Email Event | Info Alert | Ultrasonic obstacle `< 5 cm` detected past `30°` |
| `detectare_magnet` | Push + Email Event | Warning Alert | Reed magnet failed to confirm alignment within `5000 ms` |

---

## Engineering Analysis: Actuators, Power Budget & BOM

### Why Dual PWM Servos Over Solenoids & Maglocks?

| Criteria | Fail-Safe Solenoid Lock | Electromagnetic Maglock | Dual SG90 PWM Servo *(Chosen)* |
| :--- | :--- | :--- | :--- |
| **Holding Power** | High continuous Joule heating | Constant standby coil draw | **~10 mA idle** once deadbolt locks at `90°` |
| **Position Feedback** | Open-loop (energized / off) | Open-loop (no travel check) | **Internal potentiometer loop** + external Reed check |
| **Kinematics & Speed** | Instantaneous binary snap | Binary release | **Variable angular velocity** (`±2° / 40 ms` stepped ramp) |
| **Power Failure Behavior** | Unlocks on power loss (Fail-Safe) | Doors fall open without UPS | Physical deadbolt friction keeps latch seated |

### Theoretical Current & Power Budget (`5.1V / 2.4A` Supply)

| Subsystem | Idle / Standby Draw | Active Peak Load | Notes |
| :--- | :---: | :---: | :--- |
| ESP32 DevKit V1 (Wi-Fi active) | ~120 mA | ~120 mA | Dual-core + station mode TX peaks |
| HC-SR04 Ultrasonic Sensor | ~15 mA | ~15 mA | 40 kHz periodic pings every `40 ms` |
| LM393 Magnetic Reed Module | < 1 mA | < 1 mA | Optical/comparator quiescent current |
| 2x Micro Servo SG90 (Mechanical Load) | 2 × ~10 mA = **20 mA** | 2 × ~400 mA = **800 mA** | Peak during simultaneous stall/motion |
| **Total System Current** | **$I_{\text{standby}} = 156\text{ mA}$** | **$I_{\text{peak}} \approx 936\text{ mA} \approx 1\text{ A}$** | **2.4× headroom** under `2.4A` Power Bank ceiling |

### Bill of Materials (Prototype Total: 142 RON)

<details>
<summary>Expand full component list & unit pricing (Optimus Digital & Dedeman)</summary>

| Qty | Component | Source | Unit Price (RON) | Subtotal (RON) |
| :---: | :--- | :--- | :---: | :---: |
| 1 | ESP32 DevKit V1 | Optimus Digital | 30 | 30 |
| 2 | Micro Servo SG90 (9g) | Optimus Digital | 14 | 28 |
| 1 | HC-SR04 Ultrasonic Distance Sensor | Optimus Digital | 7 | 7 |
| 1 | Magnetic Reed Switch Module (LM393) | Optimus Digital | 6 | 6 |
| 2 | Tactile Push-Button | Optimus Digital | 2 | 4 |
| 1 | Logic Level Converter *(tested, replaced by 3.3V bus)* | Optimus Digital | 6 | 6 |
| 1 | Dupont Jumper Wire Assortment | Optimus Digital | 15 | 15 |
| 1 | Wood Panels, Metal Hinge & Aluminum L-Profiles | Dedeman | 46 | 46 |
| **Total** | | | | **142 RON** |

</details>

---

## Hardware Build, Wokwi & Blynk Gallery

| Final Powered Prototype | Timber Frame, L-Bracket & Hinge | Close-Up Electromechanical Wiring |
| :---: | :---: | :---: |
| ![Final Powered Prototype](assets/hardware/prototype_front.jpg) | ![Timber Frame & Hinge](assets/hardware/build_hinge_frame.jpg) | ![Electromechanical Wiring](assets/hardware/build_wiring_closeup.jpg) |

| Workbench Bus-Bar Testing | Wokwi Circuit Simulation & Serial Monitor |
| :---: | :---: |
| ![Workbench Bus-Bar Testing](assets/hardware/build_workbench_busbars.jpg) | ![Wokwi Simulation](assets/diagrams/wokwi_simulation.png) |

| Blynk Web Dashboard (Auto Mode) | Blynk Push Alert & Event Rules |
| :---: | :---: |
| ![Blynk Web Dashboard](assets/blynk/blynk_web_dashboard.png) | ![Blynk Events Config](assets/blynk/blynk_events_config.png) |

### Blynk Mobile Telemetry Across Live Firmware States

![Blynk Mobile Telemetry States](assets/blynk/blynk_mobile_states.png)

---

## Real-World Hardware Debugging Lessons

- **Eliminating Breadboard Contact Resistance:** Early servo brownouts triggered ESP32 resets whenever inrush currents spiked near `1 A`. Replacing the solderless breadboard with two **10-pin soldered copper power rails** (`5V VCC` and `GND`) fed by a spliced USB power cable stabilized the `5.1V` rail.
- **Thermal Tolerance During Header Soldering:** Fast conductive heat along continuous copper pin rails initially softened the plastic header spacers; adjusting dwell time and tinning technique yielded mechanically rigid distribution bus-bars.
- **2-Hour Faulty Logic Converter Isolation:** Ultrasonic echo dropouts were initially blamed on code timing or the ESP32 GPIO peripheral. Systematic multimeter rail checks + verbose `Serial.println()` diagnostics proved the bidirectional level shifter IC had failed internally, leading to the clean dedicated `3.3V` sensor rail architecture.
- **Mechanical Horn & Hinge Alignment:** Mounting Servo #1 to swing `0°–90°` cleanly without binding required iterative horn calibration and rigid aluminum L-braces inside the wood frame.
- **HC-SR04 Acoustic Blanking (`0°–30°`) & Known Safety Trade-off:** On the v1 physical scale model, the HC-SR04's wide acoustic cone (~15°–30°) picks up parasitic reflections from the swinging door leaf below `30°`, triggering false E-Stops when approaching the frame. Gating sonar checks by `currentPos > 30` keeps the firmware and Digital Twin faithful to the v1 hardware build, with a known safety trade-off: `0°–30°` overlaps the jamb *pinch zone* during closing (mitigated on v1 only by the LM393 Reed deadbolt interlock and low SG90 torque). Unlike a single 1D IR break-beam—which only catches obstacles crossing one line—full-sweep v2 protection requires a **multi-zone ToF array (`VL53L5CX`)** or a **doorway camera + edge ML model** that dynamically masks the known door-leaf pose from `currentPos`, backed by **actuator current-sensing anti-pinch**.

---

## Setup, Flashing & Local Testing

### 1. Arduino IDE Setup

1. Clone this repository and copy [`firmware/smart_door/secrets.example.h`](firmware/smart_door/secrets.example.h) to `firmware/smart_door/secrets.h`:
   ```bash
   cp firmware/smart_door/secrets.example.h firmware/smart_door/secrets.h
   ```
2. Fill in `BLYNK_TEMPLATE_ID`, `BLYNK_TEMPLATE_NAME`, `BLYNK_AUTH_TOKEN`, `WIFI_SSID`, and `WIFI_PASS` inside `secrets.h` *(ignored automatically by [`.gitignore`](.gitignore))*.
3. Install board package **`esp32` by Espressif Systems** and libraries **`Blynk`** (`blynkkk`) + **`ESP32Servo`** (`madhephaestus`).
4. Configure your Blynk Template with virtual pins `V0–V6` and Events `obstacol_detectat` & `detectare_magnet`.
5. Open `firmware/smart_door/smart_door.ino`, select **DOIT ESP32 DEVKIT V1**, and upload (`115200 baud` Serial Monitor).

### 2. PlatformIO & Wokwi Simulation

```bash
# Build firmware with PlatformIO CLI
pio run

# Upload & attach serial monitor (115200 baud)
pio run --target upload && pio device monitor
```

Open [`simulation/diagram.json`](simulation/diagram.json) in **Wokwi for VS Code** (paired with [`simulation/wokwi.toml`](simulation/wokwi.toml)) or test the FSM directly in your browser using the **[Digital Twin Workbench](docs/index.html)**.

### 3. Run Automated FSM Logic & Hygiene Tests

```bash
python -m unittest discover -s tests -v
```

---

## Team & Contributions

Built collaboratively at **University Politehnica of Bucharest — ACS (2025–2026)**:

- **Cezar-Adrian Coman ([`@ADCezar`](https://github.com/ADCezar))** — Physical scale model design & carpentry (wood structure, metal hinge, aluminum L-profile door frame), electromechanical integration (dual SG90 mounting, Reed/ultrasonic/button placement & soldered power bus-bars), hardware video filming & post-production editing.
- **Luca-Mihail Manea ([`@ingkenny`](https://github.com/ingkenny))** — Core ESP32 C++ control architecture & PWM actuation logic, Blynk IoT Cloud configuration, Web & Mobile UI dashboards, and push-alert event pipeline.
- **Shared Contributions** — System architecture & component selection, HC-SR04 calibration & blind-zone tuning, 5V→3.3V debugging & rail redesign, full integration testing, and technical documentation.

---

## License

Released under the [MIT License](LICENSE).
