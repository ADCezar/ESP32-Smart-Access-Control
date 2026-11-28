/**
 * Browser-native Digital Twin of firmware/smart_door/smart_door.ino
 * Faithfully mirrors ESP32 state variables, 40ms/50ms timers, ultrasonic math,
 * 30 deg blind-zone guard, 5000ms Reed alignment watchdog, and Blynk V0-V6 logic.
 */
(() => {
  const I18N = {
    en: {
      subtitle: "Hardware-Accurate Digital Twin  •  Dual SG90 + HC-SR04 + Reed Switch + Blynk Cloud",
      ytDemo: "YouTube Hardware Demo",
      repoBtn: "GitHub Repository",
      reboot: "Reboot ESP32",
      cadTitle: "Architectural CAD Bench (Top-Down View)",
      scenariosLabel: "Quick Verification Scenarios (Section 8)",
      sc1Title: "1. Nominal Auto Cycle",
      sc1Sub: "V6 Auto -> Open / Close",
      sc2Title: "2. Ultrasonic E-Stop (< 5 cm)",
      sc2Sub: "Stops past 30 deg + alert",
      sc3Title: "3. Reed Watchdog (5s)",
      sc3Sub: "Jam frame -> abort deadbolt",
      sc4Title: "4. Manual Button Context",
      sc4Sub: "Open -> Pause -> Reverse",
      distLabel: "HC-SR04 Obstacle Distance (Drag block or slide)",
      outOfRange: "Simulate 30 ms echo timeout (999 cm safe sentinel)",
      mechLabel: "Mechanical Frame & Local Push-Buttons (Manual Only)",
      jamDoor: "Jam Door (Block Reed Magnet on GPIO 32)",
      btnInt: "Interior Button (GPIO 33)",
      btnExt: "Exterior Button (GPIO 25)",
      blynkTitle: "Blynk IoT Mobile Replica",
      modeAuto: "1 - Auto Mode (Blynk Control)",
      modeManual: "2 - Manual Mode (Physical Buttons)",
      currState: "Current Telemetry State (V3 / V4)",
      v0Open: "Open Door",
      v1Close: "Close Door",
      v2Stop: "STOP / Pause",
      serialTitle: "Serial Monitor (115200 baud)",
      clear: "Clear",
      estopBanner: "EMERGENCY STOP — OBSTACLE < 5 cm",
      manualIgnored: "Manual Mode active: switch V6 to Auto Mode to use Blynk buttons.",
      autoIgnored: "Auto Mode active: physical buttons locked out (if (!isManualMode) return).",
      bootBanner: "--- SYSTEM STARTED (Manual Mode) ---",
    },
    ro: {
      subtitle: "Geamăn Digital Exact Firmware  •  Dual SG90 + HC-SR04 + Senzor Reed + Blynk Cloud",
      ytDemo: "Demo Video YouTube",
      repoBtn: "Cod Sursă GitHub",
      reboot: "Repornește ESP32",
      cadTitle: "Stand CAD Arhitectural (Vedere de Sus)",
      scenariosLabel: "Scenarii Rapide de Testare (Capitolul 8)",
      sc1Title: "1. Ciclu Nominal Auto",
      sc1Sub: "V6 Auto -> Deschidere / Închidere",
      sc2Title: "2. E-Stop Ultrasonic (< 5 cm)",
      sc2Sub: "Oprire peste 30° + alertă",
      sc3Title: "3. Watchdog Reed (5s)",
      sc3Sub: "Blocaj toc -> refuz zăvor",
      sc4Title: "4. Buton Fizic Manual",
      sc4Sub: "Deschide -> Pauză -> Reversie",
      distLabel: "Distanță Obstacol HC-SR04 (Trage blocul sau glisează)",
      outOfRange: "Simulează timeout ecou 30 ms (santinelă 999 cm)",
      mechLabel: "Cadru Mecanic & Butoane Fizice (Doar în Mod Manual)",
      jamDoor: "Blochează Ușa (Împiedică Magnet Reed GPIO 32)",
      btnInt: "Buton Interior (GPIO 33)",
      btnExt: "Buton Exterior (GPIO 25)",
      blynkTitle: "Replică Aplicație Blynk IoT",
      modeAuto: "1 - Mod Auto (Control Blynk)",
      modeManual: "2 - Mod Manual (Butoane Fizice)",
      currState: "Stare Curentă Telemetrie (V3 / V4)",
      v0Open: "Deschide Ușa",
      v1Close: "Închide Ușa",
      v2Stop: "STOP / Pauză",
      serialTitle: "Serial Monitor (115200 baud)",
      clear: "Șterge",
      estopBanner: "OPRIRE DE URGENȚĂ — OBSTACOL < 5 cm",
      manualIgnored: "Mod Manual activ: comută V6 pe Mod Auto pentru butoanele Blynk.",
      autoIgnored: "Mod Auto activ: butoanele fizice sunt blocate (if (!isManualMode) return).",
      bootBanner: "--- SISTEM PORNIT (Mod Manual) ---",
    },
  };

  let lang = "en";

  // === EXACT ESP32 FIRMWARE STATE ===
  const state = {
    bootAtMs: performance.now(),
    currentPos: 0,
    targetPos: 0,
    boltPos: 90,
    isPaused: false,
    notificationSent: false,
    isLocked: true,
    isManualMode: true,
    isWaitingForMagnet: false,
    inchidereStartTime: 0,
    delayUntilMs: 0,
    pendingLockFinalize: false,
    lockSettleAtMs: 0,
    doorJammed: false,
    obstacleCm: 28,
    echoTimeout: false,
    currentMessage: "",
    currentColor: "#800080",
    estopActive: false,
    lastBtnPulseMs: 0,
  };

  // Geometry constants for SVG coordinate mapping
  const HINGE_X = 165;
  const HINGE_Y = 95;
  const DOOR_LEN = 220;
  // Obstacle block lies along the door swing path at x = 230..450
  const OBSTACLE_BASE_X = 278;

  const $ = (id) => document.getElementById(id);

  function uptimeSec() {
    return Math.floor((performance.now() - state.bootAtMs) / 1000);
  }

  function appendSerial(line, cls = "") {
    const box = $("serialLog");
    const div = document.createElement("div");
    div.className = "serial-line " + cls;
    div.textContent = `[${String(uptimeSec()).padStart(3, "0")}s] ${line}`;
    box.appendChild(div);
    while (box.children.length > 140) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  }

  function appendTerminal(line) {
    const term = $("blynkTerminal");
    const div = document.createElement("div");
    div.textContent = `< ${line}`;
    term.appendChild(div);
    while (term.children.length > 80) term.removeChild(term.firstChild);
    term.scrollTop = term.scrollHeight;
  }

  function showPushAlert(eventCode, body) {
    $("pushTitle").textContent = `Blynk Event: ${eventCode}`;
    $("pushBody").textContent = body;
    $("pushToast").classList.add("visible");
    appendSerial(`[BLYNK.logEvent] ${eventCode} -> "${body}"`, "warn");
  }

  function hidePushAlert() {
    $("pushToast").classList.remove("visible");
  }

  // Exact hardware magnet check: reed trips LOW only when leaf <= 2 deg & unjammed
  function readMagnetPin() {
    return state.currentPos <= 2 && !state.doorJammed ? "LOW" : "HIGH";
  }

  // Exact HC-SR04 firmware calculation: (duration == 0) ? 999 : duration * 0.034 / 2
  function measureUltrasonic() {
    if (state.echoTimeout) {
      return { durationUs: 0, distanceCm: 999 };
    }
    const distanceCm = Math.round(state.obstacleCm);
    const durationUs = Math.round((distanceCm * 2) / 0.034);
    return { durationUs, distanceCm };
  }

  function updateStatus(msg, colorHex, logToTerminal = false) {
    if (state.currentMessage !== msg || state.currentColor !== colorHex) {
      state.currentMessage = msg;
      state.currentColor = colorHex;

      $("v4Led").style.background = colorHex;
      $("v4Led").style.boxShadow = `0 0 18px ${colorHex}`;
      $("blynkStatusMsg").textContent = `[${uptimeSec()}s] ${msg}`;
      $("blynkStatusMsg").style.color =
        colorHex === "#FF0000" ? "#f87171" :
        colorHex === "#00FF00" ? "#4ade80" :
        colorHex === "#00FFFF" ? "#22d3ee" :
        colorHex === "#800080" ? "#c084fc" :
        colorHex === "#FFA500" ? "#fbbf24" :
        colorHex === "#0000FF" ? "#60a5fa" : "#fde047";

      appendSerial(`[STATUS] ===> ${msg}`, colorHex === "#0000FF" ? "err" : "status");
      appendTerminal(logToTerminal ? `[${uptimeSec()}s] ${msg}` : msg);
    }
  }

  function rebootEsp32() {
    state.bootAtMs = performance.now();
    state.isPaused = false;
    state.notificationSent = false;
    state.isWaitingForMagnet = false;
    state.pendingLockFinalize = false;
    state.delayUntilMs = 0;
    state.estopActive = false;
    state.currentMessage = "";
    state.currentColor = "";
    state.isManualMode = true;
    hidePushAlert();

    $("serialLog").innerHTML = "";
    $("blynkTerminal").innerHTML = "";

    appendSerial("--- ESP32 REBOOT ---", "setup");
    appendSerial("[SETUP] Running initial hardware verification sequence...", "setup");

    state.boltPos = 0;
    if (!state.doorJammed && state.currentPos <= 2) {
      appendSerial("[SETUP] Magnet detected: door aligned with frame. Locking deadbolt.", "setup");
      state.currentPos = 0;
      state.targetPos = 0;
      state.boltPos = 90;
      state.isLocked = true;
    } else {
      appendSerial("[SETUP] Magnet NOT detected: moving door to safe open position (90 deg).", "setup");
      state.currentPos = 90;
      state.targetPos = 90;
      state.boltPos = 0;
      state.isLocked = false;
    }

    appendSerial("[SETUP] Connected to Blynk Cloud! (V6 = 2)", "setup");
    $("v6Select").value = "2";
    appendTerminal(I18N[lang].bootBanner);
    updateStatus(
      state.isLocked ? "Door closed and secured" : "Door fully open",
      state.isLocked ? "#FF0000" : "#00FF00",
      true
    );
    render();
  }

  // Exact checkPhysicalButtons() falling-edge handler
  function pressPhysicalButton(which) {
    state.lastBtnPulseMs = performance.now();
    if (!state.isManualMode) {
      $("modeHint").textContent = I18N[lang].autoIgnored;
      appendSerial(`[BTN-${which}] Ignored: controller is in Auto Mode.`, "warn");
      render();
      return;
    }

    appendSerial(`[BTN-${which}] Physical button press detected.`, "btn");
    $("modeHint").textContent = "";

    if (state.isWaitingForMagnet) {
      state.isWaitingForMagnet = false;
      state.pendingLockFinalize = false;
      state.targetPos = 90;
      state.isPaused = false;
      updateStatus("Locking aborted! Reopening door...", "#FFA500", false);
    } else if (state.currentPos === 0 && state.targetPos === 0) {
      appendSerial("[FSM] Door closed -> command: OPEN", "btn");
      state.targetPos = 90;
      state.isPaused = false;
    } else if (state.currentPos === 90 && state.targetPos === 90) {
      appendSerial("[FSM] Door open -> command: CLOSE", "btn");
      state.targetPos = 0;
      state.isPaused = false;
    } else if (!state.isPaused) {
      appendSerial("[FSM] Door moving -> command: PAUSE", "btn");
      state.isPaused = true;
      updateStatus("Paused manually via physical button", "#0000FF", false);
    } else {
      appendSerial("[FSM] Door paused -> command: REVERSE", "btn");
      state.targetPos = state.targetPos === 90 ? 0 : 90;
      state.isPaused = false;
    }
    render();
  }

  // Exact Blynk V0 / V1 / V2 / V6 handlers
  function handleBlynkV0() {
    if (state.isManualMode) {
      $("modeHint").textContent = I18N[lang].manualIgnored;
      appendSerial("[BLYNK V0] Command ignored: controller is in Manual Mode.", "warn");
      return;
    }
    $("modeHint").textContent = "";
    state.targetPos = 90;
    state.isPaused = false;
  }

  function handleBlynkV1() {
    if (state.isManualMode) {
      $("modeHint").textContent = I18N[lang].manualIgnored;
      appendSerial("[BLYNK V1] Command ignored: controller is in Manual Mode.", "warn");
      return;
    }
    $("modeHint").textContent = "";
    state.targetPos = 0;
    state.isPaused = false;
  }

  function handleBlynkV2() {
    if (state.isManualMode) {
      $("modeHint").textContent = I18N[lang].manualIgnored;
      appendSerial("[BLYNK V2] Command ignored: controller is in Manual Mode.", "warn");
      return;
    }
    $("modeHint").textContent = "";
    state.isPaused = !state.isPaused;
  }

  function setBlynkV6(val) {
    const mode = Number(val);
    $("v6Select").value = String(mode);
    $("modeHint").textContent = "";
    if (mode === 1) {
      state.isManualMode = false;
      updateStatus("AUTO MODE ENABLED", "#00FFFF", true);
    } else {
      state.isManualMode = true;
      updateStatus("MANUAL MODE ENABLED", "#800080", true);
    }
    render();
  }

  // Exact 40ms moveDoor() control loop
  function tickMoveDoor() {
    const now = performance.now();
    const { distanceCm } = measureUltrasonic();

    if (now < state.delayUntilMs) {
      render();
      return;
    }

    if (state.pendingLockFinalize) {
      if (now >= state.lockSettleAtMs) {
        state.boltPos = 90;
        state.isLocked = true;
        state.isWaitingForMagnet = false;
        state.pendingLockFinalize = false;
        updateStatus("Door closed and secured", "#FF0000", true);
        state.notificationSent = false;
        hidePushAlert();
      }
      render();
      return;
    }

    // 1. Pause guard
    if (state.isPaused) {
      state.estopActive = false;
      if (state.currentMessage !== "Paused manually via physical button") {
        updateStatus("Door halted (Paused)", "#0000FF", false);
      }
      render();
      return;
    }

    // 2. Closed-loop Reed confirmation & 5s watchdog
    if (state.isWaitingForMagnet) {
      state.estopActive = false;
      if (readMagnetPin() === "LOW") {
        updateStatus("Frame contact confirmed! Engaging deadbolt...", "#FFFF00", false);
        state.pendingLockFinalize = true;
        state.lockSettleAtMs = now + 500;
      } else if (now - state.inchidereStartTime > 5000) {
        updateStatus("ERROR: Door misaligned with frame!", "#0000FF", true);
        if (!state.notificationSent) {
          showPushAlert("detectare_magnet", "Alert: Magnet not detected! Door remained ajar.");
          state.notificationSent = true;
        }
      }
      render();
      return;
    }

    // 3. Servo motion + Ultrasonic E-Stop
    if (state.currentPos !== state.targetPos) {
      if (state.currentPos > 30 && distanceCm > 0 && distanceCm < 5) {
        state.estopActive = true;
        updateStatus(`Obstacle in front of door! Distance: ${distanceCm}cm`, "#0000FF", true);
        if (!state.notificationSent) {
          showPushAlert("obstacol_detectat", "Alert: Door path is obstructed!");
          state.notificationSent = true;
        }
        render();
        return;
      }

      state.estopActive = false;
      state.notificationSent = false;

      if (state.currentPos < state.targetPos) {
        if (state.isLocked) {
          updateStatus("Retracting deadbolt...", "#FFFF00", false);
          state.boltPos = 0;
          state.isLocked = false;
          state.delayUntilMs = now + 800;
          render();
          return;
        }
        state.currentPos = Math.min(state.targetPos, state.currentPos + 2);
        updateStatus(`Door opening (${state.currentPos}*)`, "#FFA500", false);
      } else {
        if (state.isLocked) {
          state.boltPos = 0;
          state.isLocked = false;
        }
        state.currentPos = Math.max(state.targetPos, state.currentPos - 2);
        updateStatus(`Door closing (${state.currentPos}*)`, "#FFA500", false);
      }
    } else {
      state.estopActive = false;
      if (state.currentPos === 90 && state.currentMessage !== "Door fully open") {
        updateStatus("Door fully open", "#00FF00", true);
      } else if (state.currentPos === 0 && !state.isLocked && !state.isWaitingForMagnet) {
        updateStatus("Door at frame. Awaiting magnetic confirmation...", "#FFFF00", false);
        state.isWaitingForMagnet = true;
        state.inchidereStartTime = now;
      }
    }

    render();
  }

  function computeCurrentMa() {
    // Section 4.5 energy budget: ESP32 (120) + HC-SR04 (15) + Reed (1) + 2*Servo_idle (20) = 156 mA
    let mA = 120 + 15 + 1;
    const doorMoving = !state.isPaused && !state.estopActive && state.currentPos !== state.targetPos && performance.now() >= state.delayUntilMs;
    const boltMoving = performance.now() < state.delayUntilMs || state.pendingLockFinalize;
    mA += doorMoving ? 400 : 10;
    mA += boltMoving ? 400 : 10;
    return mA;
  }

  function render() {
    const now = performance.now();
    const { durationUs, distanceCm } = measureUltrasonic();
    const magnetPin = readMagnetPin();

    // Rotate door leaf clockwise from 0 deg horizontal right -> 90 deg vertical down
    $("doorLeafGroup").setAttribute("transform", `rotate(${state.currentPos} ${HINGE_X} ${HINGE_Y})`);
    $("doorServoHorn").setAttribute("transform", `rotate(${state.currentPos} 135 66)`);
    $("boltServoHorn").setAttribute("transform", `rotate(${state.boltPos === 90 ? 0 : -85} 400 72)`);

    // Deadbolt visual color & state label
    $("boltBar").setAttribute("fill", state.boltPos === 90 ? "#ef4444" : "#cbd5e1");
    $("boltLabelSvg").textContent = state.boltPos === 90 ? "BOLT LOCKED (90 deg)" : "BOLT RETRACTED (0 deg)";
    $("boltLabelSvg").setAttribute("fill", state.boltPos === 90 ? "#fca5a5" : "#94a3b8");

    // Reed switch LED
    $("reedLed").setAttribute("fill", magnetPin === "LOW" ? "#22c55e" : "#f59e0b");
    $("reedTextSvg").textContent = `REED GPIO32: ${magnetPin}`;
    $("reedTextSvg").setAttribute("fill", magnetPin === "LOW" ? "#86efac" : "#fcd34d");

    // Door angle text in CAD
    $("angleReadoutSvg").textContent = `${state.currentPos}°`;

    // Position obstacle block horizontally relative to sonar sensor at x=478
    const clampedSlider = Math.max(2, Math.min(50, state.obstacleCm));
    // At 2 cm obstacle is close to door swing zone (~405); at 50 cm farther right (~595)
    const obsX = state.echoTimeout ? 620 : Math.round(398 + ((clampedSlider - 2) / 48) * 195);
    $("obstacleBlock").setAttribute("transform", `translate(${obsX}, 205)`);
    $("obstacleDistText").textContent = state.echoTimeout ? "999 cm" : `${distanceCm} cm`;
    const obsRect = $("obstacleRect");
    if (distanceCm < 5 && !state.echoTimeout) {
      obsRect.setAttribute("fill", "#dc2626");
      obsRect.setAttribute("stroke", "#fca5a5");
    } else {
      obsRect.setAttribute("fill", "#0284c7");
      obsRect.setAttribute("stroke", "#7dd3fc");
    }

    // Sonar beam waves
    const sonarGroup = $("sonarWaves");
    sonarGroup.setAttribute("stroke", state.estopActive || (distanceCm < 5 && !state.echoTimeout) ? "#ef4444" : "#38bdf8");
    sonarGroup.style.opacity = state.echoTimeout ? "0.2" : "0.85";

    // E-STOP overlay
    $("estopBanner").classList.toggle("visible", state.estopActive);

    // Watchdog countdown pill
    const wdPill = $("watchdogPill");
    if (state.isWaitingForMagnet && !state.pendingLockFinalize) {
      const elapsed = Math.min(5.0, (now - state.inchidereStartTime) / 1000);
      const rem = Math.max(0, 5.0 - elapsed);
      wdPill.classList.add("visible");
      wdPill.textContent = rem > 0 ? `Reed Watchdog: ${rem.toFixed(1)}s` : "Reed Timeout (>5s)!";
    } else {
      wdPill.classList.remove("visible");
    }

    // Physical button highlight vs mode
    const btnActive = state.lastBtnPulseMs > 0 && now - state.lastBtnPulseMs < 240;
    $("svgBtnIntCap").setAttribute("fill", btnActive ? "#60a5fa" : "#2563eb");
    $("svgBtnExtCap").setAttribute("fill", btnActive ? "#4ade80" : "#16a34a");
    $("btnInterior").classList.toggle("locked-out", !state.isManualMode);
    $("btnExterior").classList.toggle("locked-out", !state.isManualMode);

    // Blynk buttons styling in Manual mode
    ["blynkV0", "blynkV1", "blynkV2"].forEach((id) => {
      $(id).classList.toggle("disabled-mode", state.isManualMode);
    });

    // Bench readout & Telemetry grid
    $("distValue").textContent = state.echoTimeout ? "999 cm (Timeout)" : `${distanceCm} cm`;
    $("echoPhysics").textContent = state.echoTimeout
      ? "pulseIn(27, HIGH, 30000) -> 0 us (sentinel 999 cm)"
      : `Echo duration: ${durationUs} us  •  (d = ${durationUs} * 0.034 / 2)`;

    $("telDoor").textContent = `${state.currentPos}° / target ${state.targetPos}°`;
    $("telDoorSub").textContent = state.currentPos <= 30 ? "Inside 30° blind-zone" : "Ultrasonic E-Stop armed";

    $("telBolt").textContent = `${state.boltPos}° (${state.isLocked ? "LOCKED" : "OPEN"})`;
    $("telBoltSub").textContent = state.isLocked ? "Deadbolt blocking leaf" : "Retracted clear";

    $("telSonar").textContent = state.echoTimeout ? "999 cm" : `${distanceCm} cm`;
    $("telSonarSub").textContent = state.echoTimeout ? "0 us timeout" : `${durationUs} us round-trip`;

    $("telReed").textContent = `${magnetPin} (${magnetPin === "LOW" ? "Contact" : "Open"})`;
    $("telReedSub").textContent = state.doorJammed ? "Jammed / obstructed" : "Normal switch";

    $("telButtons").textContent = btnActive ? "PRESSED (LOW)" : "IDLE (PULLUP HIGH)";
    $("telButtonsSub").textContent = state.isManualMode ? "Manual authority active" : "Locked out (Auto Mode)";

    const mA = computeCurrentMa();
    $("telPower").textContent = `${mA} mA @ 5.1V`;
    $("telPowerSub").textContent = mA >= 500 ? "Active servo load (< 2.4A cap)" : "Nominal standby (~156 mA)";
  }

  function applyLanguage(nextLang) {
    lang = nextLang;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      if (I18N[lang][k]) el.textContent = I18N[lang][k];
    });
    $("langEn").classList.toggle("active", lang === "en");
    $("langRo").classList.toggle("active", lang === "ro");
  }

  // === DRAGGABLE OBSTACLE ON SVG ===
  function setupSvgDrag() {
    const svg = $("cadSvg");
    const obs = $("obstacleBlock");
    let dragging = false;

    const updateFromClientX = (clientX) => {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = 0;
      const svgPt = pt.matrixTransform(svg.getScreenCTM().inverse());
      const cm = Math.round(2 + ((svgPt.x - 398) / 195) * 48);
      state.obstacleCm = Math.max(2, Math.min(50, cm));
      state.echoTimeout = false;
      $("chkTimeout").checked = false;
      $("distSlider").value = String(state.obstacleCm);
      render();
    };

    obs.addEventListener("pointerdown", (e) => {
      dragging = true;
      obs.setPointerCapture(e.pointerId);
      updateFromClientX(e.clientX);
    });
    obs.addEventListener("pointermove", (e) => {
      if (dragging) updateFromClientX(e.clientX);
    });
    obs.addEventListener("pointerup", () => { dragging = false; });
    obs.addEventListener("pointercancel", () => { dragging = false; });
  }

  // === VERIFICATION SCENARIOS (SECTION 8) ===
  function runScenario(id) {
    hidePushAlert();
    state.notificationSent = false;
    state.isPaused = false;
    state.delayUntilMs = 0;
    state.pendingLockFinalize = false;

    if (id === 1) {
      // Nominal Auto Open or Close
      state.doorJammed = false;
      $("chkJam").checked = false;
      state.echoTimeout = false;
      $("chkTimeout").checked = false;
      state.obstacleCm = 35;
      $("distSlider").value = "35";
      setBlynkV6(1);
      if (state.currentPos < 45) handleBlynkV0();
      else handleBlynkV1();
    } else if (id === 2) {
      // Ultrasonic E-Stop (< 5 cm past 30 deg)
      state.doorJammed = false;
      $("chkJam").checked = false;
      state.echoTimeout = false;
      $("chkTimeout").checked = false;
      state.obstacleCm = 3;
      $("distSlider").value = "3";
      state.currentPos = 0;
      state.targetPos = 0;
      state.isLocked = true;
      state.boltPos = 90;
      state.isWaitingForMagnet = false;
      setBlynkV6(1);
      handleBlynkV0();
    } else if (id === 3) {
      // 5s Reed Alignment Watchdog
      state.doorJammed = true;
      $("chkJam").checked = true;
      state.echoTimeout = false;
      $("chkTimeout").checked = false;
      state.obstacleCm = 35;
      $("distSlider").value = "35";
      state.currentPos = 24; // Close fast into frame so user sees timeout within ~5s
      state.targetPos = 24;
      state.isLocked = false;
      state.boltPos = 0;
      state.isWaitingForMagnet = false;
      setBlynkV6(1);
      handleBlynkV1();
    } else if (id === 4) {
      // Manual single-button context Open -> Pause -> Reverse
      state.doorJammed = false;
      $("chkJam").checked = false;
      state.echoTimeout = false;
      $("chkTimeout").checked = false;
      state.obstacleCm = 35;
      $("distSlider").value = "35";
      setBlynkV6(2);
      if (state.currentPos === 0 && state.targetPos === 0) {
        pressPhysicalButton(1);
      } else {
        pressPhysicalButton(2);
      }
    }
    render();
  }

  function init() {
    $("distSlider").addEventListener("input", (e) => {
      state.obstacleCm = Number(e.target.value);
      state.echoTimeout = false;
      $("chkTimeout").checked = false;
      render();
    });

    $("chkTimeout").addEventListener("change", (e) => {
      state.echoTimeout = e.target.checked;
      render();
    });

    $("chkJam").addEventListener("change", (e) => {
      state.doorJammed = e.target.checked;
      render();
    });

    $("btnInterior").addEventListener("click", () => pressPhysicalButton(1));
    $("btnExterior").addEventListener("click", () => pressPhysicalButton(2));
    $("svgBtnInt").addEventListener("click", () => pressPhysicalButton(1));
    $("svgBtnExt").addEventListener("click", () => pressPhysicalButton(2));

    $("blynkV0").addEventListener("click", handleBlynkV0);
    $("blynkV1").addEventListener("click", handleBlynkV1);
    $("blynkV2").addEventListener("click", handleBlynkV2);
    $("v6Select").addEventListener("change", (e) => setBlynkV6(e.target.value));

    $("btnReboot").addEventListener("click", rebootEsp32);
    $("btnClearSerial").addEventListener("click", () => { $("serialLog").innerHTML = ""; });
    $("pushClose").addEventListener("click", hidePushAlert);

    $("sc1").addEventListener("click", () => runScenario(1));
    $("sc2").addEventListener("click", () => runScenario(2));
    $("sc3").addEventListener("click", () => runScenario(3));
    $("sc4").addEventListener("click", () => runScenario(4));

    $("langEn").addEventListener("click", () => applyLanguage("en"));
    $("langRo").addEventListener("click", () => applyLanguage("ro"));

    setupSvgDrag();
    applyLanguage("en");
    rebootEsp32();

    // 40 ms timer matching ESP32 timer.setInterval(40L, moveDoor)
    setInterval(tickMoveDoor, 40);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
