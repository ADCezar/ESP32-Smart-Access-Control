/**
 * Browser-native Digital Twin of firmware/smart_door/smart_door.ino
 * Faithfully mirrors ESP32 state variables, 40ms/50ms timers, ultrasonic math,
 * 30 deg blind-zone guard, 5000ms Reed alignment watchdog, and Blynk V0-V6 logic.
 */
(() => {
  const I18N = {
    en: {
      subtitle: "Digital Twin",
      ytDemo: "Hardware Demo",
      repoBtn: "GitHub",
      reboot: "Reboot ESP32",
      cadTitle: "Architectural CAD Bench",
      scenariosLabel: "Quick Verification Scenarios",
      sc1Title: "1. Nominal Auto Cycle",
      sc1Sub: "V6 Auto -> Open / Close",
      sc2Title: "2. Ultrasonic E-Stop",
      sc2Sub: "< 5 cm past 30° + alert",
      sc3Title: "3. Reed Watchdog (5s)",
      sc3Sub: "Jam frame -> abort lock",
      sc4Title: "4. Manual Keycap Cycle",
      sc4Sub: "Open -> Pause -> Reverse",
      distLabel: "HC-SR04 Obstacle Distance",
      outOfRange: "Simulate 30 ms timeout (999 cm sentinel)",
      mechLabel: "Frame Interlock & Physical Switches",
      jamDoor: "Jam Door (Block Reed Magnet on GPIO 32)",
      btnInt: "Interior",
      btnExt: "Exterior",
      blynkTitle: "Blynk IoT Remote",
      modeAuto: "1 - Auto (Blynk Cloud)",
      modeManual: "2 - Manual (Buttons)",
      currState: "Telemetry Status (V3 / V4)",
      v0Open: "Open Door",
      v1Close: "Close Door",
      v2Stop: "STOP / Pause",
      serialTitle: "Serial Monitor",
      clear: "Clear",
      estopBanner: "EMERGENCY STOP — OBSTACLE < 5 CM",
      manualIgnored: "Manual Mode active: switch V6 to Auto to use Blynk remote.",
      autoIgnored: "Auto Mode active: physical buttons locked out (if (!isManualMode) return).",
      bootBanner: "--- SYSTEM STARTED (Manual Mode) ---",
    },
    ro: {
      subtitle: "Geamăn Digital",
      ytDemo: "Demo Video",
      repoBtn: "GitHub",
      reboot: "Repornește ESP32",
      cadTitle: "Stand CAD Arhitectural",
      scenariosLabel: "Scenarii Rapide de Verificare",
      sc1Title: "1. Ciclu Nominal Auto",
      sc1Sub: "V6 Auto -> Deschide / Închide",
      sc2Title: "2. E-Stop Ultrasonic",
      sc2Sub: "< 5 cm peste 30° + alertă",
      sc3Title: "3. Watchdog Reed (5s)",
      sc3Sub: "Blocaj toc -> refuz zăvor",
      sc4Title: "4. Buton Fizic Manual",
      sc4Sub: "Deschide -> Pauză -> Reversie",
      distLabel: "Distanță Obstacol HC-SR04",
      outOfRange: "Simulează timeout 30 ms (santinelă 999 cm)",
      mechLabel: "Interblocare Toc & Butoane Fizice",
      jamDoor: "Blochează Ușa (Magnet Reed GPIO 32)",
      btnInt: "Interior",
      btnExt: "Exterior",
      blynkTitle: "Telecomandă Blynk IoT",
      modeAuto: "1 - Auto (Blynk Cloud)",
      modeManual: "2 - Manual (Butoane)",
      currState: "Telemetrie Stare (V3 / V4)",
      v0Open: "Deschide Ușa",
      v1Close: "Închide Ușa",
      v2Stop: "STOP / Pauză",
      serialTitle: "Serial Monitor",
      clear: "Șterge",
      estopBanner: "OPRIRE DE URGENȚĂ — OBSTACOL < 5 CM",
      manualIgnored: "Mod Manual activ: comută V6 pe Auto pentru butoanele Blynk.",
      autoIgnored: "Mod Auto activ: butoanele fizice blocate (if (!isManualMode) return).",
      bootBanner: "--- SISTEM PORNIT (Mod Manual) ---",
    },
  };

  let lang = "en";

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
    currentColor: "#FF0000",
    estopActive: false,
    lastBtnPulseMs: 0,
  };

  const HINGE_X = 165;
  const HINGE_Y = 95;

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

  function readMagnetPin() {
    return state.currentPos <= 2 && !state.doorJammed ? "LOW" : "HIGH";
  }

  function measureUltrasonic() {
    if (state.echoTimeout) {
      return { durationUs: 0, distanceCm: 999 };
    }
    const distanceCm = Math.round(state.obstacleCm);
    const durationUs = Math.round((distanceCm * 2) / 0.034);
    return { durationUs, distanceCm };
  }

  // Strictly enforces matte daylight ink + International Orange (#EA580C) / Emerald (#059669)
  function mapDaylightIndicator(firmwareHex) {
    if (firmwareHex === "#00FF00") return { color: "#059669", tag: "OPEN" };
    if (firmwareHex === "#00FFFF") return { color: "#059669", tag: "AUTO" };
    if (firmwareHex === "#0000FF") return { color: "#EA580C", tag: "ALERT" };
    if (firmwareHex === "#FFA500") return { color: "#EA580C", tag: "MOVING" };
    if (firmwareHex === "#FFFF00") return { color: "#EA580C", tag: "WAIT" };
    if (firmwareHex === "#800080") return { color: "#18181B", tag: "MANUAL" };
    return { color: "#18181B", tag: "LOCKED" };
  }

  function updateStatus(msg, colorHex, logToTerminal = false) {
    if (state.currentMessage !== msg || state.currentColor !== colorHex) {
      state.currentMessage = msg;
      state.currentColor = colorHex;

      const { color: uiAccent, tag } = mapDaylightIndicator(colorHex);
      $("v4Led").style.background = uiAccent;
      $("v4Hex").textContent = tag;
      if ($("v4Unit")) $("v4Unit").title = `Blynk V4 LED (${colorHex})`;
      $("blynkStatusMsg").textContent = `[${uptimeSec()}s] ${msg}`;
      $("blynkStatusMsg").style.color = uiAccent;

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
    $("modeHint").textContent = "";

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

    if (state.isPaused) {
      state.estopActive = false;
      if (state.currentMessage !== "Paused manually via physical button") {
        updateStatus("Door halted (Paused)", "#0000FF", false);
      }
      render();
      return;
    }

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
    const isMoving = !state.isPaused && !state.estopActive && state.currentPos !== state.targetPos && now >= state.delayUntilMs;

    // Door leaf + hinge servo rotation
    $("doorLeafGroup").setAttribute("transform", `rotate(${state.currentPos} ${HINGE_X} ${HINGE_Y})`);
    $("doorServoHorn").setAttribute("transform", `rotate(${state.currentPos} 130 58)`);
    $("doorLeafRect").setAttribute("stroke", isMoving ? "#EA580C" : "#18181B");
    $("doorHornRect").setAttribute("fill", isMoving ? "#EA580C" : "#18181B");
    $("angleReadoutSvg").textContent = `${state.currentPos}°`;
    $("angleReadoutSvg").setAttribute("fill", state.estopActive ? "#EA580C" : "#18181B");

    // Deadbolt actuator
    $("boltServoHorn").setAttribute("transform", `rotate(${state.boltPos === 90 ? 0 : -85} 401 64)`);
    $("boltBar").setAttribute("fill", state.boltPos === 90 ? "#EA580C" : "#D4D4D8");
    $("boltLabelSvg").textContent = state.boltPos === 90 ? "LOCKED (90 DEG)" : "RETRACTED (0 DEG)";
    $("boltLabelSvg").setAttribute("fill", state.boltPos === 90 ? "#EA580C" : "#71717A");

    // Reed switch indicator (strictly Emerald LOW vs Orange HIGH)
    $("reedLed").setAttribute("fill", magnetPin === "LOW" ? "#059669" : "#EA580C");
    $("reedTextSvg").textContent = `REED GPIO32: ${magnetPin}`;

    // Draggable obstacle geometry (2..50 cm -> x = 398..600)
    const clampedSlider = Math.max(2, Math.min(50, state.obstacleCm));
    const obsX = state.echoTimeout ? 636 : Math.round(398 + ((clampedSlider - 2) / 48) * 202);
    $("obstacleBlock").setAttribute("transform", `translate(${obsX}, 198)`);
    $("obstacleDistText").textContent = state.echoTimeout ? "999 cm" : `${distanceCm} cm`;

    const obstacleAlert = distanceCm < 5 && !state.echoTimeout;
    $("obstacleRect").setAttribute("fill", obstacleAlert ? "#EA580C" : "#FFFFFF");
    $("obstacleRect").setAttribute("stroke", obstacleAlert ? "#C2410C" : "#18181B");
    $("obstacleLabelTop").setAttribute("fill", obstacleAlert ? "#FED7AA" : "#71717A");
    $("obstacleDistText").setAttribute("fill", obstacleAlert ? "#FFFFFF" : "#18181B");

    $("sonarWaves").setAttribute("stroke", state.estopActive || obstacleAlert ? "#EA580C" : "#71717A");
    $("sonarWaves").style.opacity = state.echoTimeout ? "0.22" : "0.9";

    $("estopBanner").classList.toggle("visible", state.estopActive);

    // Watchdog countdown pill
    const wdPill = $("watchdogPill");
    if (state.isWaitingForMagnet && !state.pendingLockFinalize) {
      const elapsed = Math.min(5.0, (now - state.inchidereStartTime) / 1000);
      const rem = Math.max(0, 5.0 - elapsed);
      wdPill.classList.add("visible");
      wdPill.textContent = rem > 0 ? `WATCHDOG ${rem.toFixed(1)}S` : "REED TIMEOUT (>5S)";
    } else {
      wdPill.classList.remove("visible");
    }

    // Physical button state
    const btnActive = state.lastBtnPulseMs > 0 && now - state.lastBtnPulseMs < 240;
    $("svgBtnIntCap").setAttribute("fill", btnActive ? "#EA580C" : "#18181B");
    $("svgBtnExtCap").setAttribute("fill", btnActive ? "#EA580C" : "#18181B");
    $("btnInterior").classList.toggle("locked-out", !state.isManualMode);
    $("btnExterior").classList.toggle("locked-out", !state.isManualMode);

    ["blynkV0", "blynkV1", "blynkV2"].forEach((id) => {
      $(id).classList.toggle("disabled-mode", state.isManualMode);
    });

    // Bench & Unified Telemetry Bar
    $("distValue").textContent = state.echoTimeout ? "999 cm (Timeout)" : `${distanceCm} cm`;
    $("echoPhysics").textContent = state.echoTimeout
      ? "pulseIn(27, HIGH, 30000) -> 0 us (999 cm sentinel)"
      : `Echo: ${durationUs} us (d = ${durationUs} * 0.034 / 2)`;

    $("telDoor").textContent = `${state.currentPos}° -> ${state.targetPos}°`;
    $("telDoorSub").textContent = state.currentPos <= 30 ? "30° blind-zone" : "E-Stop armed";

    $("telBolt").textContent = `${state.boltPos}° (${state.isLocked ? "LOCKED" : "OPEN"})`;
    $("telBoltSub").textContent = state.isLocked ? "Blocking leaf" : "Retracted clear";

    $("telSonar").textContent = state.echoTimeout ? "999 cm" : `${distanceCm} cm`;
    $("telSonarSub").textContent = state.echoTimeout ? "0 us timeout" : `${durationUs} us echo`;

    if ($("telReed")) {
      $("telReed").textContent = `${magnetPin} (${magnetPin === "LOW" ? "Closed" : "Open"})`;
      $("telReedSub").textContent = state.doorJammed ? "Jammed" : "Normal switch";
    }

    const mA = computeCurrentMa();
    if ($("telPower")) {
      $("telPower").textContent = `${mA} mA`;
      $("telPowerSub").textContent = mA >= 500 ? "Active servo load" : "Nominal idle";
    }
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

  function setupSvgDrag() {
    const svg = $("cadSvg");
    const obs = $("obstacleBlock");
    let dragging = false;

    const updateFromClientX = (clientX) => {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = 0;
      const svgPt = pt.matrixTransform(svg.getScreenCTM().inverse());
      const cm = Math.round(2 + ((svgPt.x - 398) / 202) * 48);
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

  function runScenario(id) {
    hidePushAlert();
    state.notificationSent = false;
    state.isPaused = false;
    state.delayUntilMs = 0;
    state.pendingLockFinalize = false;

    if (id === 1) {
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
      state.doorJammed = true;
      $("chkJam").checked = true;
      state.echoTimeout = false;
      $("chkTimeout").checked = false;
      state.obstacleCm = 35;
      $("distSlider").value = "35";
      state.currentPos = 24;
      state.targetPos = 24;
      state.isLocked = false;
      state.boltPos = 0;
      state.isWaitingForMagnet = false;
      setBlynkV6(1);
      handleBlynkV1();
    } else if (id === 4) {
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

    setInterval(tickMoveDoor, 40);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
