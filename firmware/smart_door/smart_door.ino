/**
 * ESP32 Smart Access Control System
 *
 * Non-blocking dual-servo electromechanical door controller with:
 * - Physical deadbolt interlock (SG90 door actuator + SG90 deadbolt)
 * - Closed-loop door-frame alignment verification (LM393 Reed switch)
 * - Real-time ultrasonic obstacle avoidance / E-Stop (HC-SR04)
 * - Dual-button unified local control (Manual mode) & Blynk IoT Cloud (Auto mode)
 */

#define BLYNK_PRINT Serial
#include "secrets.h"

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>
#include <BlynkSimpleEsp32_SSL.h>
#include <ESP32Servo.h>

// === HARDWARE PINOUT ===
#define SERVO_PIN 18   // Primary door actuator (SG90 PWM)
#define ZAVOR_PIN 19   // Deadbolt latch actuator (SG90 PWM)
#define TRIG_PIN 26    // Ultrasonic HC-SR04 Trigger
#define ECHO_PIN 27    // Ultrasonic HC-SR04 Echo (3.3V-safe rail / divider)
#define MAGNET_PIN 32  // Magnetic Reed switch module (3-wire, active LOW, VCC 3.3V)

// Unified local manual push-buttons (INPUT_PULLUP, active LOW)
#define BTN_1_PIN 33   // Interior push-button
#define BTN_2_PIN 25   // Exterior push-button

Servo usaServo;
Servo servoZavor;

BlynkTimer timer;
WidgetTerminal terminal(V3);

// === CONTROL STATE VARIABLES ===
int currentPos = 0;
int targetPos = 0;
bool isPaused = false;
bool notificationSent = false;
bool isLocked = true;

// Auto / Manual authority control
bool isManualMode = true;  // Boots in Manual Mode by default
bool lastBtn1State = HIGH;
bool lastBtn2State = HIGH;

// Closed-loop magnetic confirmation watchdog
bool isWaitingForMagnet = false;
unsigned long inchidereStartTime = 0;

String currentMessage = "";
String currentColor = "";

// Forward declarations
void moveDoor();
void checkPhysicalButtons();
void maintainCloudConnection();
void updateStatus(String msg, String colorHex, bool logToTerminal = false);

void setup() {
  Serial.begin(115200);
  Serial.println("\n\n--- ESP32 REBOOT ---");

  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);

  // LM393 Reed comparator module drives push-pull output; no internal pull-up needed
  pinMode(MAGNET_PIN, INPUT);

  // Physical push-buttons wired to GND (LOW = pressed)
  pinMode(BTN_1_PIN, INPUT_PULLUP);
  pinMode(BTN_2_PIN, INPUT_PULLUP);

  ESP32PWM::allocateTimer(0);
  ESP32PWM::allocateTimer(1);

  usaServo.setPeriodHertz(50);
  servoZavor.setPeriodHertz(50);

  usaServo.attach(SERVO_PIN, 500, 2500);
  servoZavor.attach(ZAVOR_PIN, 500, 2500);

  // --- SAFE HARDWARE BOOT SELF-CHECK ---
  Serial.println("[SETUP] Running initial hardware verification sequence...");

  servoZavor.write(0);  // Retract deadbolt before inspecting door state
  delay(1000);

  if (digitalRead(MAGNET_PIN) == LOW) {
    Serial.println("[SETUP] Magnet detected: door aligned with frame. Locking deadbolt.");
    usaServo.write(0);
    delay(500);
    servoZavor.write(90);
    isLocked = true;
    currentPos = 0;
    targetPos = 0;
  } else {
    Serial.println("[SETUP] Magnet NOT detected: moving door to safe open position (90 deg).");
    usaServo.write(90);
    isLocked = false;
    currentPos = 90;
    targetPos = 90;
  }

  Serial.println("[SETUP] Starting non-blocking Wi-Fi & TLS Blynk connection: " + String(WIFI_SSID) + " ...");

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  // Non-blocking TLS configuration so local Manual Mode operates even if Wi-Fi/cloud is offline
  Blynk.config(BLYNK_AUTH_TOKEN, "blynk.cloud", 443);

  // Schedule non-blocking control and connectivity tasks
  timer.setInterval(40L, moveDoor);
  timer.setInterval(50L, checkPhysicalButtons);
  timer.setInterval(10000L, maintainCloudConnection);
}

BLYNK_CONNECTED() {
  Serial.println("[BLYNK] Connected to Blynk Cloud over TLS (port 443)!");

  // Synchronize Blynk mode selector (1 = Auto Mode, 2 = Manual Mode)
  Blynk.virtualWrite(V6, isManualMode ? 2 : 1);

  terminal.clear();
  terminal.println(isManualMode ? "--- SYSTEM STARTED (Manual Mode) ---" : "--- SYSTEM CONNECTED (Auto Mode) ---");
  terminal.flush();
}

void maintainCloudConnection() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[WIFI] Disconnected; attempting reconnect...");
    WiFi.reconnect();
  }
}

void updateStatus(String msg, String colorHex, bool logToTerminal) {
  if (currentMessage != msg || currentColor != colorHex) {
    currentMessage = msg;
    currentColor = colorHex;

    Serial.println("[STATUS] ===> " + msg);

    if (Blynk.connected()) {
      Blynk.setProperty(V4, "color", colorHex);
      Blynk.virtualWrite(V4, 255);

      if (logToTerminal) {
        terminal.println("[" + String(millis() / 1000) + "s] " + msg);
      } else {
        terminal.println(msg);
      }
      terminal.flush();
    }
  }
}

// === UNIFIED PHYSICAL BUTTON HANDLER (MANUAL MODE) ===
void checkPhysicalButtons() {
  if (!isManualMode) return;

  bool currentBtn1 = digitalRead(BTN_1_PIN);
  bool currentBtn2 = digitalRead(BTN_2_PIN);

  // Falling-edge detection (HIGH -> LOW press transition)
  if ((currentBtn1 == LOW && lastBtn1State == HIGH) ||
      (currentBtn2 == LOW && lastBtn2State == HIGH)) {
    Serial.println("[BTN] Physical button press detected.");

    if (isWaitingForMagnet) {
      isWaitingForMagnet = false;
      targetPos = 90;
      isPaused = false;
      updateStatus("Locking aborted! Reopening door...", "#FFA500", false);
    } else if (currentPos == 0 && targetPos == 0) {
      Serial.println("[FSM] Door closed -> command: OPEN");
      targetPos = 90;
      isPaused = false;
    } else if (currentPos == 90 && targetPos == 90) {
      Serial.println("[FSM] Door open -> command: CLOSE");
      targetPos = 0;
      isPaused = false;
    } else if (!isPaused) {
      Serial.println("[FSM] Door moving -> command: PAUSE");
      isPaused = true;
      updateStatus("Paused manually via physical button", "#0000FF", false);
    } else {
      Serial.println("[FSM] Door paused -> command: REVERSE");
      targetPos = (targetPos == 90) ? 0 : 90;
      isPaused = false;
    }
  }

  lastBtn1State = currentBtn1;
  lastBtn2State = currentBtn2;
}

// === ACTUATOR & SAFETY SENSOR FSM ===
void moveDoor() {
  // Acoustic trigger pulse (10 us HIGH)
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  // Non-blocking 30 ms timeout prevents infinite wait when no echo returns
  long duration = pulseIn(ECHO_PIN, HIGH, 30000);
  int distance = (duration == 0) ? 999 : max(1, (int)(duration * 0.034 / 2));

  // 1. Pause state guard
  if (isPaused) {
    if (currentMessage != "Paused manually via physical button") {
      updateStatus("Door halted (Paused)", "#0000FF", false);
    }
    return;
  }

  // 2. Closed-loop magnetic frame alignment & watchdog
  if (isWaitingForMagnet) {
    if (digitalRead(MAGNET_PIN) == LOW) {
      updateStatus("Frame contact confirmed! Engaging deadbolt...", "#FFFF00", false);
      delay(500);
      servoZavor.write(90);
      isLocked = true;
      isWaitingForMagnet = false;
      updateStatus("Door closed and secured", "#FF0000", true);
      notificationSent = false;
    } else if (millis() - inchidereStartTime > 5000) {
      updateStatus("ERROR: Door misaligned with frame!", "#0000FF", true);
      if (!notificationSent && Blynk.connected()) {
        Blynk.logEvent("detectare_magnet", "Alert: Magnet not detected! Door remained ajar.");
        notificationSent = true;
      }
    }
    return;
  }

  // 3. Smooth servo stepping & ultrasonic obstacle E-Stop
  if (currentPos != targetPos) {
    // Ignore close frame reflections below 30 deg; stop immediately on < 5 cm obstacle
    if (currentPos > 30 && distance > 0 && distance < 5) {
      updateStatus("Obstacle in front of door! Distance: " + String(distance) + "cm", "#0000FF", true);

      if (!notificationSent && Blynk.connected()) {
        Blynk.logEvent("obstacol_detectat", "Alert: Door path is obstructed!");
        notificationSent = true;
      }
      return;
    }

    notificationSent = false;

    // OPENING
    if (currentPos < targetPos) {
      if (isLocked) {
        updateStatus("Retracting deadbolt...", "#FFFF00", false);
        servoZavor.write(0);
        delay(800);
        isLocked = false;
      }
      currentPos += 2;
      if (currentPos > targetPos) currentPos = targetPos;
      updateStatus("Door opening (" + String(currentPos) + "*)", "#FFA500", false);
    }
    // CLOSING
    else if (currentPos > targetPos) {
      if (isLocked) {
        servoZavor.write(0);
        isLocked = false;
      }
      currentPos -= 2;
      if (currentPos < targetPos) currentPos = targetPos;
      updateStatus("Door closing (" + String(currentPos) + "*)", "#FFA500", false);
    }

    usaServo.write(currentPos);
  } else {
    // 4. End-of-travel state transitions
    if (currentPos == 90 && currentMessage != "Door fully open") {
      updateStatus("Door fully open", "#00FF00", true);
    } else if (currentPos == 0 && !isLocked && !isWaitingForMagnet) {
      updateStatus("Door at frame. Awaiting magnetic confirmation...", "#FFFF00", false);
      isWaitingForMagnet = true;
      inchidereStartTime = millis();
    }
  }
}

// === BLYNK CLOUD COMMAND HANDLERS (AUTO MODE) ===
BLYNK_WRITE(V0) {
  if (isManualMode) {
    Serial.println("[BLYNK] Command ignored: controller is in Manual Mode.");
    return;
  }
  if (param.asInt() == 1) {
    if (isWaitingForMagnet) {
      isWaitingForMagnet = false;
      updateStatus("Locking aborted! Reopening door...", "#FFA500", false);
    }
    targetPos = 90;
    isPaused = false;
  }
}

BLYNK_WRITE(V1) {
  if (isManualMode) return;
  if (param.asInt() == 1) {
    targetPos = 0;
    isPaused = false;
  }
}

BLYNK_WRITE(V2) {
  if (isManualMode) return;
  if (param.asInt() == 1) {
    isPaused = !isPaused;
  }
}

BLYNK_WRITE(V6) {
  int menuSelection = param.asInt();
  if (menuSelection == 1) {
    isManualMode = false;
    updateStatus("AUTO MODE ENABLED", "#00FFFF", true);
  } else if (menuSelection == 2) {
    isManualMode = true;
    updateStatus("MANUAL MODE ENABLED", "#800080", true);
  }
}

void loop() {
  if (WiFi.status() == WL_CONNECTED) {
    Blynk.run();
  }
  timer.run();
}
