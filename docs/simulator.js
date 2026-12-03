/**
 * Browser-native Interactive Simulator for firmware/smart_door/smart_door.ino
 * Mirrors the exact 40ms moveDoor() and 50ms checkPhysicalButtons() state machine,
 * ultrasonic time-of-flight formula, 30 deg blind-zone guard, 5s Reed watchdog,
 * Blynk V0-V6 authority separation, Light/Dark themes, and natural EN/RO copy.
 */
(() => {
  const I18N = {
    en: {
      subtitle: "Interactive Simulator",
      deviceOnline: "Device online",
      ytDemo: "Demo ↗",
      reboot: "Reboot ESP32",
      cadTitle: "Architectural CAD bench",
      topViewLabel: "TOP-DOWN VIEW",
      estopIdle: "EMERGENCY STOP",
      estopActive: "EMERGENCY STOP · < 5 CM",
      scenariosLabel: "Quick verification",
      scenariosCount: "4 hardware scenarios",
      sc1Title: "Nominal auto cycle",
      sc1Sub: "V6 auto -> open / close",
      sc2Title: "Ultrasonic E-stop",
      sc2Sub: "< 5 cm past 30° + alert",
      sc3Title: "Reed watchdog",
      sc3Sub: "5 s · abort deadbolt",
      sc4Title: "Manual button context",
      sc4Sub: "Open -> pause -> reverse",
      distLabel: "Ultrasonic distance",
      outOfRange: "Simulate echo timeout",
      outOfRangeHint: "30 ms / 999 cm safe sentinel",
      blindZoneNote: "0°–30° blanking mirrors the v1 prototype sonar mount (avoids door-leaf echo); v2 replaces it with ToF/ML full-sweep detection + anti-pinch.",
      mechLabel: "Sensors & physical buttons",
      mechSub: "LOCAL / MANUAL MODE ONLY",
      jamDoor: "Simulate magnet misalignment",
      jamDoorHint: "Keep Reed GPIO 32 HIGH — blocks deadbolt lock",
      btnInt: "Interior button",
      btnExt: "Exterior button",
      doorServoLabel: "Door servo",
      boltServoLabel: "Deadbolt servo",
      sonarLabel: "Ultrasonic",
      blynkTitle: "Blynk IoT companion",
      controlModeLabel: "Control mode",
      modeAuto: "1 — Auto mode (Blynk control)",
      modeManual: "2 — Manual mode (Physical buttons)",
      currState: "CURRENT STATE",
      lastEventIdle: "LAST EVENT",
      noActiveAlerts: "No faults recorded",
      v0Open: "Open door",
      v1Close: "Close door",
      v2Stop: "STOP / Pause",
      serialTitle: "Serial monitor",
      clear: "Clear",
      connected: "Connected",
      autoScroll: "Auto-scroll ↓",
      manualIgnored: "Manual mode active: switch Control mode (V6) to Auto to send cloud commands.",
      autoIgnored: "Auto mode active: physical buttons ignored (if (!isManualMode) return).",
      bootBanner: "--- SYSTEM STARTED (Manual mode) ---",
      doorClosed: "Closed",
      doorOpen: "Fully open",
      doorMoving: "In motion",
      doorPaused: "Paused",
      boltLocked: "Locked",
      boltRetracted: "Retracted",
      cadClosedLocked: "CLOSED & LOCKED",
      cadFullyOpen: "FULLY OPEN",
      cadOpening: "OPENING",
      cadClosing: "CLOSING",
      cadEstop: "E-STOP HALTED",
      cadPaused: "PAUSED",
      cadWaitReed: "AWAITING REED",
      cadBlindZone: "30° BLIND ZONE",
      cadObstacle: "OBSTACLE",
      switchDark: "Switch to dark mode",
      switchLight: "Switch to light mode",
    },
    ro: {
      subtitle: "Simulator interactiv",
      deviceOnline: "Dispozitiv conectat",
      ytDemo: "Demo video ↗",
      reboot: "Repornește ESP32",
      cadTitle: "Stand CAD arhitectural",
      topViewLabel: "VEDERE DE SUS",
      estopIdle: "OPRIRE DE URGENȚĂ",
      estopActive: "OPRIRE URGENȚĂ · < 5 CM",
      scenariosLabel: "Verificare rapidă",
      scenariosCount: "4 scenarii hardware",
      sc1Title: "Ciclu nominal Auto",
      sc1Sub: "V6 auto -> deschidere / închidere",
      sc2Title: "Oprire E-Stop ultrasonic",
      sc2Sub: "< 5 cm peste 30° + alertă",
      sc3Title: "Watchdog senzor Reed",
      sc3Sub: "5 s · anulează blocarea",
      sc4Title: "Buton fizic contextual",
      sc4Sub: "Deschide -> pauză -> inversează",
      distLabel: "Distanță ultrasonică",
      outOfRange: "Simulează expirare ecou (timeout)",
      outOfRangeHint: "30 ms / santinelă sigură 999 cm",
      blindZoneNote: "Mascarea 0°–30° reflectă montajul v1 al sonarului (evită ecoul foii ușii); v2 trece la detecție ToF/ML pe toată cursa + anti-pinch.",
      mechLabel: "Senzori și butoane fizice",
      mechSub: "DOAR ÎN MODUL MANUAL",
      jamDoor: "Simulează lipsă contact magnetic",
      jamDoorHint: "Reed GPIO 32 rămâne HIGH — fără blocare",
      btnInt: "Buton interior",
      btnExt: "Buton exterior",
      doorServoLabel: "Servomotor ușă",
      boltServoLabel: "Servomotor zăvor",
      sonarLabel: "Senzor ultrasonic",
      blynkTitle: "Panou Blynk IoT",
      controlModeLabel: "Mod de control",
      modeAuto: "1 — Mod Auto (Control Blynk)",
      modeManual: "2 — Mod Manual (Butoane fizice)",
      currState: "STARE CURENTĂ",
      lastEventIdle: "ULTIMUL EVENIMENT",
      noActiveAlerts: "Nicio eroare înregistrată",
      v0Open: "Deschide ușa",
      v1Close: "Închide ușa",
      v2Stop: "STOP / Pauză",
      serialTitle: "Monitor serial",
      clear: "Șterge",
      connected: "Conectat",
      autoScroll: "Derulare automată ↓",
      manualIgnored: "Mod Manual activ: comută Mod de control (V6) pe Auto pentru comenzi din cloud.",
      autoIgnored: "Mod Auto activ: butoanele fizice sunt ignorate (if (!isManualMode) return).",
      bootBanner: "--- SISTEM PORNIT (Mod Manual) ---",
      doorClosed: "Închisă",
      doorOpen: "Deschisă complet",
      doorMoving: "În mișcare",
      doorPaused: "În pauză",
      boltLocked: "Blocat",
      boltRetracted: "Retras",
      cadClosedLocked: "ÎNCHISĂ ȘI BLOCATĂ",
      cadFullyOpen: "DESCHISĂ COMPLET",
      cadOpening: "SE DESCHIDE",
      cadClosing: "SE ÎNCHIDE",
      cadEstop: "OPRIRE E-STOP",
      cadPaused: "ÎN PAUZĂ",
      cadWaitReed: "AȘTEAPTĂ REED",
      cadBlindZone: "ZONĂ OARBĂ 30°",
      cadObstacle: "OBSTACOL",
      switchDark: "Comută la modul întunecat",
      switchLight: "Comută la modul luminos",
    },
  };

  let lang = "en";
  let theme = "light";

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
    statusKey: "closedSecured",
    statusParams: {},
    currentColor: "#FF0000",
    estopActive: false,
    lastBtnPulseMs: 0,
    lastEventTime: null,
    lastEventText: null,
  };

  const HINGE_X = 168;
  const HINGE_Y = 121;
  const $ = (id) => document.getElementById(id);

  function t(key) {
    return (I18N[lang] && I18N[lang][key]) || I18N.en[key] || key;
  }

  function formatStatusMessage(key, params = {}) {
    if (lang === "ro") {
      switch (key) {
        case "closedSecured": return "Ușă închisă și asigurată";
        case "fullyOpen": return "Ușă deschisă complet";
        case "autoMode": return "MOD AUTO ACTIVAT";
        case "manualMode": return "MOD MANUAL ACTIVAT";
        case "abortLock": return "Blocare anulată! Ușa se redeschide...";
        case "pausedBtn": return "Oprit manual din butonul fizic";
        case "pausedHalted": return "Ușă oprită (Pauză)";
        case "confirmLock": return "Contact confirmat! Se blochează zăvorul...";
        case "reedError": return "EROARE: Ușa nu s-a așezat pe toc!";
        case "obstacleEstop": return `Obstacol în fața ușii! Distanță: ${params.d} cm`;
        case "retractBolt": return "Se retrage zăvorul...";
        case "openingDeg": return `Ușă în curs de deschidere (${params.deg}°)`;
        case "closingDeg": return `Ușă în curs de închidere (${params.deg}°)`;
        case "waitMagnet": return "Ușă la toc. Așteaptare confirmare...";
        default: return key;
      }
    }
    switch (key) {
      case "closedSecured": return "Door closed and secured";
      case "fullyOpen": return "Door fully open";
      case "autoMode": return "AUTO MODE ENABLED";
      case "manualMode": return "MANUAL MODE ENABLED";
      case "abortLock": return "Locking aborted! Reopening door...";
      case "pausedBtn": return "Paused via physical button";
      case "pausedHalted": return "Door halted (Paused)";
      case "confirmLock": return "Frame contact confirmed! Engaging deadbolt...";
      case "reedError": return "ERROR: Door misaligned with frame!";
      case "obstacleEstop": return `Obstacle detected! Distance: ${params.d} cm`;
      case "retractBolt": return "Retracting deadbolt...";
      case "openingDeg": return `Door opening (${params.deg}°)`;
      case "closingDeg": return `Door closing (${params.deg}°)`;
      case "waitMagnet": return "Door at frame. Awaiting Reed confirmation...";
      default: return key;
    }
  }

  function uptimeSec() {
    return Math.floor((performance.now() - state.bootAtMs) / 1000);
  }

  function appendSerial(tag, msg, cls = "") {
    const box = $("serialLog");
    const row = document.createElement("div");
    row.className = "serial-row " + cls;

    const cTime = document.createElement("span");
    cTime.className = "serial-row-time";
    cTime.textContent = `${uptimeSec()}s`;

    const cTag = document.createElement("span");
    cTag.className = "serial-row-tag";
    cTag.textContent = tag;

    const cMsg = document.createElement("span");
    cMsg.className = "serial-row-msg";
    cMsg.textContent = msg;

    row.append(cTime, cTag, cMsg);
    box.appendChild(row);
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

  function recordEvent(eventCode, body) {
    state.lastEventTime = `${uptimeSec()}s`;
    state.lastEventText = `${eventCode} · ${body}`;
    appendSerial("EVENT", `${eventCode} -> ${body}`, "warn");
  }

  function clearEventBanner() {
    state.lastEventTime = null;
    state.lastEventText = null;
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

  function statusAccentClass(colorHex) {
    if (colorHex === "#0000FF" || colorHex === "#FFA500" || colorHex === "#FFFF00") {
      return "orange";
    }
    if (colorHex === "#00FF00" || colorHex === "#00FFFF") {
      return "";
    }
    return "muted";
  }

  function updateStatus(key, colorHex, logToTerminal = false, params = {}) {
    const prevMsg = formatStatusMessage(state.statusKey, state.statusParams);
    const nextMsg = formatStatusMessage(key, params);
    if (prevMsg !== nextMsg || state.currentColor !== colorHex) {
      state.statusKey = key;
      state.statusParams = params;
      state.currentColor = colorHex;

      appendSerial("STATUS", `-> ${nextMsg}`, colorHex === "#0000FF" ? "err" : "status");
      appendTerminal(logToTerminal ? `[${uptimeSec()}s] ${nextMsg}` : nextMsg);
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
    state.statusKey = "";
    state.currentColor = "";
    state.isManualMode = true;
    clearEventBanner();

    $("serialLog").innerHTML = "";
    $("blynkTerminal").innerHTML = "";
    $("modeHint").textContent = "";

    appendSerial("SETUP", "ESP32 rebooting -> checking initial hardware state...", "setup");

    state.boltPos = 0;
    if (!state.doorJammed && state.currentPos <= 2) {
      appendSerial("SETUP", "Magnet detected on GPIO 32 -> locking deadbolt at 0 deg.", "setup");
      state.currentPos = 0;
      state.targetPos = 0;
      state.boltPos = 90;
      state.isLocked = true;
    } else {
      appendSerial("SETUP", "Magnet absent -> moving door safely to 90 deg open.", "setup");
      state.currentPos = 90;
      state.targetPos = 90;
      state.boltPos = 0;
      state.isLocked = false;
    }

    appendSerial("SETUP", "Connected to Blynk Cloud (V6 = 2, Manual Mode).", "setup");
    $("v6Select").value = "2";
    appendTerminal(t("bootBanner"));
    updateStatus(
      state.isLocked ? "closedSecured" : "fullyOpen",
      state.isLocked ? "#FF0000" : "#00FF00",
      true
    );
    render();
  }

  function pressPhysicalButton(which) {
    state.lastBtnPulseMs = performance.now();
    if (!state.isManualMode) {
      $("modeHint").textContent = t("autoIgnored");
      appendSerial(`BTN-${which}`, "Ignored (controller is in Auto mode).", "warn");
      render();
      return;
    }

    appendSerial(`BTN-${which}`, "Falling-edge press detected (INPUT_PULLUP).", "btn");
    $("modeHint").textContent = "";

    if (state.isWaitingForMagnet) {
      state.isWaitingForMagnet = false;
      state.pendingLockFinalize = false;
      state.targetPos = 90;
      state.isPaused = false;
      appendSerial("FSM", "Awaiting Reed -> ABORT lock & OPEN (90 deg)", "btn");
      updateStatus("abortLock", "#FFA500", false);
    } else if (state.currentPos === 0 && state.targetPos === 0) {
      state.targetPos = 90;
      state.isPaused = false;
      appendSerial("FSM", "Door closed -> OPEN (target 90 deg)", "btn");
    } else if (state.currentPos === 90 && state.targetPos === 90) {
      state.targetPos = 0;
      state.isPaused = false;
      appendSerial("FSM", "Door open -> CLOSE (target 0 deg)", "btn");
    } else if (!state.isPaused) {
      state.isPaused = true;
      appendSerial("FSM", "Door moving -> PAUSE", "btn");
      updateStatus("pausedBtn", "#0000FF", false);
    } else {
      state.targetPos = state.targetPos === 90 ? 0 : 90;
      state.isPaused = false;
      appendSerial("FSM", `Door paused -> REVERSE (target ${state.targetPos} deg)`, "btn");
    }
    render();
  }

  function handleBlynkV0() {
    if (state.isManualMode) {
      $("modeHint").textContent = t("manualIgnored");
      appendSerial("BLYNK", "V0 ignored (Manual mode active).", "warn");
      return;
    }
    $("modeHint").textContent = "";
    if (state.isWaitingForMagnet) {
      state.isWaitingForMagnet = false;
      state.pendingLockFinalize = false;
      updateStatus("abortLock", "#FFA500", false);
    }
    state.targetPos = 90;
    state.isPaused = false;
    render();
  }

  function handleBlynkV1() {
    if (state.isManualMode) {
      $("modeHint").textContent = t("manualIgnored");
      appendSerial("BLYNK", "V1 ignored (Manual mode active).", "warn");
      return;
    }
    $("modeHint").textContent = "";
    state.targetPos = 0;
    state.isPaused = false;
  }

  function handleBlynkV2() {
    if (state.isManualMode) {
      $("modeHint").textContent = t("manualIgnored");
      appendSerial("BLYNK", "V2 ignored (Manual mode active).", "warn");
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
      updateStatus("autoMode", "#00FFFF", true);
    } else {
      state.isManualMode = true;
      updateStatus("manualMode", "#800080", true);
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
        updateStatus("closedSecured", "#FF0000", true);
        state.notificationSent = false;
        clearEventBanner();
      }
      render();
      return;
    }

    if (state.isPaused) {
      state.estopActive = false;
      if (state.statusKey !== "pausedBtn") {
        updateStatus("pausedHalted", "#0000FF", false);
      }
      render();
      return;
    }

    if (state.isWaitingForMagnet) {
      state.estopActive = false;
      if (readMagnetPin() === "LOW") {
        updateStatus("confirmLock", "#FFFF00", false);
        state.pendingLockFinalize = true;
        state.lockSettleAtMs = now + 500;
      } else if (now - state.inchidereStartTime > 5000) {
        updateStatus("reedError", "#0000FF", true);
        if (!state.notificationSent) {
          recordEvent(
            "detectare_magnet",
            lang === "ro" ? "Magnet nedetectat — ușa a rămas întredeschisă" : "Magnet not detected — door remained ajar"
          );
          state.notificationSent = true;
        }
      }
      render();
      return;
    }

    if (state.currentPos !== state.targetPos) {
      if (state.currentPos > 30 && distanceCm > 0 && distanceCm < 5) {
        state.estopActive = true;
        updateStatus("obstacleEstop", "#0000FF", true, { d: distanceCm });
        if (!state.notificationSent) {
          recordEvent(
            "obstacol_detectat",
            lang === "ro" ? "Obstacol detectat pe traiectoria ușii" : "Door path was obstructed"
          );
          state.notificationSent = true;
        }
        render();
        return;
      }

      state.estopActive = false;
      state.notificationSent = false;

      if (state.currentPos < state.targetPos) {
        if (state.isLocked) {
          updateStatus("retractBolt", "#FFFF00", false);
          state.boltPos = 0;
          state.isLocked = false;
          state.delayUntilMs = now + 800;
          render();
          return;
        }
        state.currentPos = Math.min(state.targetPos, state.currentPos + 2);
        updateStatus("openingDeg", "#FFA500", false, { deg: state.currentPos });
      } else {
        if (state.isLocked) {
          state.boltPos = 0;
          state.isLocked = false;
        }
        state.currentPos = Math.max(state.targetPos, state.currentPos - 2);
        updateStatus("closingDeg", "#FFA500", false, { deg: state.currentPos });
      }
    } else {
      state.estopActive = false;
      if (state.currentPos === 90 && state.statusKey !== "fullyOpen") {
        updateStatus("fullyOpen", "#00FF00", true);
      } else if (state.currentPos === 0 && !state.isLocked && !state.isWaitingForMagnet) {
        updateStatus("waitMagnet", "#FFFF00", false);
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

  function getCadSubLabel() {
    if (state.estopActive) return t("cadEstop");
    if (state.isPaused) return t("cadPaused");
    if (state.isWaitingForMagnet) return t("cadWaitReed");
    if (state.currentPos < state.targetPos) return t("cadOpening");
    if (state.currentPos > state.targetPos) return t("cadClosing");
    return state.currentPos >= 90 ? t("cadFullyOpen") : t("cadClosedLocked");
  }

  function render() {
    const now = performance.now();
    const { durationUs, distanceCm } = measureUltrasonic();
    const magnetPin = readMagnetPin();
    const isMoving = !state.isPaused && !state.estopActive && state.currentPos !== state.targetPos && now >= state.delayUntilMs;

    // Door leaf + hinge servo rotation
    $("doorLeafGroup").setAttribute("transform", `rotate(${state.currentPos} ${HINGE_X} ${HINGE_Y})`);
    $("doorServoHorn").setAttribute("transform", `rotate(${state.currentPos} 164 87)`);
    $("doorLeafRect").setAttribute("stroke", isMoving ? "var(--orange)" : "var(--ink)");
    $("doorHornArm").setAttribute("stroke", isMoving ? "var(--orange)" : "var(--ink)");

    $("angleReadoutSvg").textContent = `${state.currentPos}°`;
    $("angleReadoutSvg").setAttribute("fill", state.estopActive ? "var(--orange)" : "var(--ink)");
    $("stateSubSvg").textContent = getCadSubLabel();
    $("stateSubSvg").setAttribute("fill", state.estopActive ? "var(--orange)" : "var(--ink-muted)");

    // Deadbolt servo + sliding latch bar
    $("boltServoHorn").setAttribute("transform", `rotate(${state.boltPos === 90 ? 0 : -85} 372 85)`);
    $("boltBar").setAttribute("fill", state.boltPos === 90 ? "var(--orange)" : "var(--ink-faint)");
    $("boltLabelSvg").textContent = state.boltPos === 90
      ? (lang === "ro" ? "GPIO 19 · 90° BLOCAT" : "GPIO 19 · 90° LOCKED")
      : (lang === "ro" ? "GPIO 19 · 0° RETRAS" : "GPIO 19 · 0° RETRACTED");
    $("boltLabelSvg").setAttribute("fill", state.boltPos === 90 ? "var(--orange)" : "var(--ink-muted)");

    // Reed indicator
    $("reedDotSvg").setAttribute("fill", magnetPin === "LOW" ? "var(--emerald)" : "var(--orange)");
    $("reedTextSvg").textContent = `GPIO 32 / ${magnetPin}`;

    // Obstacle position & highlight along leftward HC-SR04 beam (2..50 cm -> x = 342..212)
    const clampedSlider = Math.max(2, Math.min(50, state.obstacleCm));
    const obsX = state.echoTimeout ? 206 : Math.round(342 - ((clampedSlider - 2) / 48) * 130);
    $("obstacleBlock").setAttribute("transform", `translate(${obsX}, 192)`);
    $("obstacleBlock").style.opacity = state.echoTimeout ? "0.6" : "1";
    $("obstacleDistText").textContent = state.echoTimeout ? "999 cm" : `${distanceCm} cm`;

    const obsAlert = distanceCm < 5 && !state.echoTimeout;
    $("obstacleRect").setAttribute("stroke", obsAlert ? "var(--orange)" : "var(--ink)");
    $("obstacleRect").setAttribute("fill", obsAlert ? "var(--orange-soft)" : "var(--surface)");
    $("obstacleDistText").setAttribute("fill", obsAlert ? "var(--orange)" : "var(--ink)");
    $("sonarWaves").setAttribute("stroke", state.estopActive || obsAlert ? "var(--orange)" : "var(--ink-faint)");
    $("sonarWaves").style.opacity = state.echoTimeout ? "0.25" : "0.95";

    // E-STOP pill (top-right inside CAD frame)
    $("estopBanner").classList.toggle("active", state.estopActive);
    $("estopText").textContent = state.estopActive ? t("estopActive") : t("estopIdle");

    // Watchdog countdown
    const wdPill = $("watchdogPill");
    if (state.isWaitingForMagnet && !state.pendingLockFinalize) {
      const elapsed = Math.min(5.0, (now - state.inchidereStartTime) / 1000);
      const rem = Math.max(0, 5.0 - elapsed);
      wdPill.classList.add("visible");
      wdPill.textContent = rem > 0 ? `WATCHDOG ${rem.toFixed(1)}S` : "TIMEOUT >5S";
    } else {
      wdPill.classList.remove("visible");
    }

    // Physical button pulse
    const btnActive = state.lastBtnPulseMs > 0 && now - state.lastBtnPulseMs < 240;
    $("svgBtnIntCap").setAttribute("stroke", btnActive ? "var(--orange)" : "var(--ink)");
    $("svgBtnExtCap").setAttribute("stroke", btnActive ? "var(--orange)" : "var(--ink)");
    $("btnInterior").classList.toggle("locked-out", !state.isManualMode);
    $("btnExterior").classList.toggle("locked-out", !state.isManualMode);

    ["blynkV0", "blynkV1", "blynkV2"].forEach((id) => {
      $(id).classList.toggle("disabled-mode", state.isManualMode);
    });

    // Control deck & bottom 3 telemetry cards
    if (state.echoTimeout) {
      $("distValue").textContent = "999";
      $("distUnit").textContent = "cm";
    } else {
      $("distValue").textContent = String(distanceCm);
      $("distUnit").textContent = "cm";
    }

    $("telDoor").textContent = `${state.currentPos}°`;
    if (state.estopActive) $("telDoorSub").textContent = t("cadEstop");
    else if (state.isPaused) $("telDoorSub").textContent = t("doorPaused");
    else if (isMoving) $("telDoorSub").textContent = t("doorMoving");
    else $("telDoorSub").textContent = state.currentPos >= 90 ? t("doorOpen") : t("doorClosed");

    $("telBolt").textContent = `${state.boltPos}°`;
    $("telBoltSub").textContent = state.isLocked ? t("boltLocked") : t("boltRetracted");

    $("telSonar").textContent = state.echoTimeout ? "999 cm" : `${distanceCm} cm`;
    $("telSonarSub").textContent = state.echoTimeout ? "Timeout 0 µs" : `Echo ${durationUs} µs`;

    // Blynk Companion State Hero + Last Event
    $("blynkStatusMsg").textContent = formatStatusMessage(state.statusKey, state.statusParams);
    $("v4AngleHero").textContent = `${state.currentPos}°`;
    const ledCls = statusAccentClass(state.currentColor);
    $("v4Led").className = "dot" + (ledCls ? " " + ledCls : "");

    const leBox = $("lastEventBox");
    if (state.lastEventText) {
      leBox.classList.add("alert");
      $("lastEventLabel").textContent = `${t("lastEventIdle")} / ${state.lastEventTime}`;
      $("lastEventBody").textContent = state.lastEventText;
    } else {
      leBox.classList.remove("alert");
      $("lastEventLabel").textContent = t("lastEventIdle");
      $("lastEventBody").textContent = t("noActiveAlerts");
    }

    const mA = computeCurrentMa();
    $("serialBusMeta").textContent = `115200 baud · ${mA} mA`;
  }

  function updateThemeToggleLabel() {
    const label = theme === "dark" ? t("switchLight") : t("switchDark");
    const btn = $("themeToggle");
    if (btn) {
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
    }
  }

  function applyLanguage(nextLang) {
    lang = nextLang;
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      if (I18N[lang][k]) el.textContent = I18N[lang][k];
    });
    $("langEn").classList.toggle("active", lang === "en");
    $("langRo").classList.toggle("active", lang === "ro");
    $("langEn").setAttribute("aria-pressed", String(lang === "en"));
    $("langRo").setAttribute("aria-pressed", String(lang === "ro"));
    updateThemeToggleLabel();
    render();
  }

  function getSystemTheme() {
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function applyTheme(nextTheme, persist = false) {
    theme = nextTheme;
    if (theme === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
      $("themeIconSun").style.display = "block";
      $("themeIconMoon").style.display = "none";
    } else {
      document.documentElement.removeAttribute("data-theme");
      $("themeIconSun").style.display = "none";
      $("themeIconMoon").style.display = "block";
    }
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (persist) {
      const sys = getSystemTheme();
      try {
        if (theme === sys) {
          localStorage.removeItem("esp32_twin_theme");
          if (meta) meta.content = "light dark";
        } else {
          localStorage.setItem("esp32_twin_theme", theme);
          if (meta) meta.content = theme;
        }
      } catch (_) {}
    } else if (meta) {
      try {
        const stored = localStorage.getItem("esp32_twin_theme");
        meta.content = (stored === "dark" || stored === "light") ? stored : "light dark";
      } catch (_) {
        meta.content = "light dark";
      }
    }
    updateThemeToggleLabel();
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
      const cm = Math.round(2 + ((342 - svgPt.x) / 130) * 48);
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

  function markActiveScenario(num) {
    ["sc1", "sc2", "sc3", "sc4"].forEach((id, i) => {
      $(id).classList.toggle("active-sc", i + 1 === num);
    });
  }

  function runScenario(id) {
    markActiveScenario(id);

    if (id !== 4) {
      clearEventBanner();
      state.notificationSent = false;
      state.isPaused = false;
      state.delayUntilMs = 0;
      state.isWaitingForMagnet = false;
      state.pendingLockFinalize = false;
    }

    if (id === 1) {
      state.doorJammed = false;
      $("chkJam").checked = false;
      state.echoTimeout = false;
      $("chkTimeout").checked = false;
      state.obstacleCm = 36;
      $("distSlider").value = "36";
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
      state.obstacleCm = 36;
      $("distSlider").value = "36";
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
      state.obstacleCm = 36;
      $("distSlider").value = "36";
      if (!state.isManualMode) {
        setBlynkV6(2);
      }
      if (state.currentPos === 0 && state.targetPos === 0) {
        pressPhysicalButton(1);
      } else {
        pressPhysicalButton(2);
      }
    }
    render();
  }

  function init() {
    let savedTheme = null;
    try {
      savedTheme = localStorage.getItem("esp32_twin_theme");
    } catch (_) {}
    const initialTheme = (savedTheme === "dark" || savedTheme === "light") ? savedTheme : getSystemTheme();
    applyTheme(initialTheme, false);

    $("themeToggle").addEventListener("click", () => {
      applyTheme(theme === "light" ? "dark" : "light", true);
    });

    window.addEventListener("storage", (e) => {
      if (e.key === "esp32_twin_theme") {
        const next = (e.newValue === "dark" || e.newValue === "light") ? e.newValue : getSystemTheme();
        applyTheme(next, false);
      }
    });

    if (window.matchMedia) {
      const mql = window.matchMedia("(prefers-color-scheme: dark)");
      mql.addEventListener("change", () => {
        try {
          const stored = localStorage.getItem("esp32_twin_theme");
          if (stored !== "dark" && stored !== "light") {
            applyTheme(getSystemTheme(), false);
          }
        } catch (_) {}
      });
    }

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
