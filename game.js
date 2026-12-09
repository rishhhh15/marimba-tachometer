(() => {
  "use strict";

  // DOM and Canvas setup
  const canvas = document.getElementById("game-canvas");
  const stage = document.querySelector(".scene-frame");
  const status = document.getElementById("game-status");
  const statePanels = Array.from(document.querySelectorAll(".state-panel"));
  const menuPanelCopy = statePanels.find((panel) => panel.dataset.gameState === "MENU")
    ?.querySelector("p:nth-of-type(2)");
  const levelOneSelectButton = document.getElementById("select-level-one-button");
  const levelTwoSelectButton = document.getElementById("select-level-two-button");
  const instructionsPanel = statePanels.find((panel) => panel.dataset.gameState === "INSTRUCTIONS");
  const instructionObjective = instructionsPanel?.querySelector("p:nth-of-type(2)");
  const instructionControlKeys = instructionsPanel?.querySelectorAll(".control-list dd");
  const nodeSelectionKeys = document.getElementById("node-selection-keys");
  const instructionsNote = instructionsPanel?.querySelector(".planned-note");
  const playingPanelCopy = statePanels.find((panel) => panel.dataset.gameState === "PLAYING")
    ?.querySelector("p:nth-of-type(2)");
  const victoryPanel = statePanels.find((panel) => panel.dataset.gameState === "VICTORY");
  const victoryPanelTitle = victoryPanel?.querySelector("h2");
  const victoryPanelCopy = victoryPanel?.querySelector("p:nth-of-type(2)");
  const defeatPanel = statePanels.find((panel) => panel.dataset.gameState === "DEFEAT");
  const defeatPanelTitle = defeatPanel?.querySelector("h2");
  const defeatPanelCopy = defeatPanel?.querySelector("p:nth-of-type(2)");
  const sceneIndexState = document.getElementById("scene-index-state");
  const sceneStateLabel = document.getElementById("scene-state-label");
  const sceneCaptionTitle = document.getElementById("scene-caption-title");
  const sceneCaptionDetail = document.getElementById("scene-caption-detail");
  const pauseGameButton = document.getElementById("pause-game-button");
  const context = canvas?.getContext("2d");
  const audioToggleButton = document.getElementById("audio-toggle-button");

  if (!canvas || !stage || !status || !context) {
    console.error("Marimba Tachometer: the foundation page or 2D Canvas context is unavailable.");
    return;
  }

  // Engine configuration and foundation-only scene state
  const MAX_DEVICE_PIXEL_RATIO = 2;
  const MAX_FRAME_DELTA = 0.05;
  const STATES = Object.freeze({
    MENU: "MENU",
    INSTRUCTIONS: "INSTRUCTIONS",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    VICTORY: "VICTORY",
    DEFEAT: "DEFEAT",
  });
  const TRANSITIONS = Object.freeze({
    MENU: new Set([STATES.INSTRUCTIONS, STATES.PLAYING]),
    INSTRUCTIONS: new Set([STATES.MENU]),
    PLAYING: new Set([STATES.PAUSED, STATES.MENU, STATES.VICTORY, STATES.DEFEAT]),
    PAUSED: new Set([STATES.PLAYING, STATES.MENU]),
    VICTORY: new Set([STATES.PLAYING, STATES.MENU]),
    DEFEAT: new Set([STATES.PLAYING, STATES.MENU]),
  });
  const STATE_PRESENTATION = Object.freeze({
    MENU: Object.freeze({ label: "MENU READY", caption: "THE CONCERT HALL", detail: "NO SESSION ACTIVE", wash: "rgba(65, 43, 25, 0.08)" }),
    INSTRUCTIONS: Object.freeze({ label: "OPERATING BRIEF", caption: "GOVERNANCE PROTOCOL", detail: "1 / 2 SELECT  ·  ARROWS TUNE", wash: "rgba(24, 38, 55, 0.18)" }),
    PLAYING: Object.freeze({ label: "SESSION ACTIVE", caption: "COUPLED FLYWHEEL SESSION", detail: "SHAFT TORQUE TRANSFER ACTIVE", wash: "rgba(77, 54, 25, 0.16)" }),
    PAUSED: Object.freeze({ label: "SESSION HELD", caption: "PAUSED SESSION", detail: "STATE PRESERVED", wash: "rgba(5, 12, 22, 0.52)" }),
    VICTORY: Object.freeze({ label: "TEST PRESENTATION", caption: "VICTORY STATE", detail: "NO OBJECTIVE TRIGGER", wash: "rgba(19, 48, 36, 0.35)" }),
    DEFEAT: Object.freeze({ label: "TEST PRESENTATION", caption: "DEFEAT STATE", detail: "NO FAILURE TRIGGER", wash: "rgba(54, 17, 23, 0.4)" }),
  });
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const VISUAL_MOTION = Object.freeze({
    leftWheelRate: 0.34,
    rightWheelRate: 0.34,
    ambientCycle: 0.22,
  });
  const ROTOR_LIMITS = Object.freeze({ minimumRpm: 120, redlineRpm: 1800 });
  const PITCH_SETTINGS = Object.freeze({
    minimumHz: 220,
    maximumHz: 880,
    defaultHz: 440,
    semitoneStep: 1,
    torqueResponse: 7,
    malletResponse: 11,
    feedbackDuration: 0.8,
  });
  const ROTOR_CONFIG = Object.freeze([
    Object.freeze({ initialRpm: 540, driveTorque: 65, resistance: 0.07, inertia: 2.2, safeRpm: 1200, warningRpm: 1380, redlineRpm: 1800 }),
    Object.freeze({ initialRpm: 1040, driveTorque: 50, resistance: 0.08, inertia: 1.9, safeRpm: 1150, warningRpm: 1360, redlineRpm: 1800 }),
  ]);
  const COUPLING_CONFIG = Object.freeze({ stiffness: 0.01, damping: 0.12, maximumStep: 1 / 120 });
  const TIDE_CONFIG = Object.freeze({
    ebbDuration: 18,
    floodDuration: 18,
    // Large enough to require pitch corrections, but still counterable at the pitch limits.
    torque: 44,
    reversalResponse: 1.1,
  });
  const DAMPENER_CONFIG = Object.freeze({
    cycleDuration: 23,
    warningDuration: 3.5,
    activeDuration: 4.5,
    recoveryDuration: 3,
    disturbanceTorque: 30,
    rampDuration: 0.7,
    // 23 seconds is intentionally incommensurate with the 18-second tide phases.
    affectedNodePatterns: Object.freeze([
      Object.freeze([1]),
      Object.freeze([0, 2]),
      Object.freeze([0, 1, 2]),
    ]),
  });
  const LEVEL_ONE_CONFIG = Object.freeze({
    countdownSeconds: 90,
    objectiveSeconds: 30,
    minimumSafeRpm: ROTOR_LIMITS.minimumRpm,
    minimumWarningRpm: ROTOR_LIMITS.minimumRpm,
    safeScorePerSecond: 12,
    completionBonus: 500,
    criticalFailureRpm: 1650,
  });
  const LEVEL_TWO_ROTOR_CONFIG = Object.freeze({
    initialRpm: 760,
    driveTorque: 52,
    resistance: 0.078,
    // Lower inertia makes the advanced node respond to player corrections sooner.
    inertia: 1.3,
    safeRpm: 1000,
    warningRpm: 1200,
    redlineRpm: 1800,
  });
  const LEVEL_TWO_CONFIG = Object.freeze({
    countdownSeconds: 75,
    objectiveSeconds: 30,
    minimumSafeRpm: 400,
    minimumWarningRpm: 500,
    safeScorePerSecond: 18,
    completionBonus: 1000,
    criticalFailureRpm: 1600,
  });
  const rotors = [...ROTOR_CONFIG, LEVEL_TWO_ROTOR_CONFIG].map((config) => ({
    ...config,
    rpm: config.initialRpm,
    pitchHz: PITCH_SETTINGS.defaultHz,
    appliedPitchHz: PITCH_SETTINGS.defaultHz,
    visualPitchHz: PITCH_SETTINGS.defaultHz,
    pitchFeedbackDirection: 0,
    pitchFeedbackRemaining: 0,
    warningState: "SAFE",
    dangerPercent: 0,
    warningPulseTime: 0,
    warningPulse: 0,
  }));
  const levelOneRotors = rotors.slice(0, 2);
  const levelTwoRotors = rotors;
  let selectedRotorIndex = 0;
  const couplingState = {
    links: Array.from({ length: 2 }, () => ({ relativeTwist: 0, torque: 0, speedDifference: 0 })),
  };
  const levelOneLinks = [couplingState.links[0]];
  const levelTwoLinks = couplingState.links;
  let gameState = STATES.MENU;
  let selectedLevel = 1;
  let sessionState = createFreshSessionState();
  const pressedKeys = new Set();
  let pointerIsDown = false;
  let sceneWidth = 0;
  let sceneHeight = 0;
  let devicePixelRatio = 1;
  let ambientTime = 0;
  const flywheelAngles = [0, Math.PI / 8, Math.PI / 4];
  let previousTimestamp = null;
  let animationFrameId = null;
  let pageVisible = document.visibilityState !== "hidden";
  let lastAnnouncedObjectiveStep = 0;

  // Web Audio is created lazily from a user gesture; persistent oscillators are
  // reused for ambience while short event cues are bounded and self-cleaning.
  const audioManager = createAudioManager();

  function createAudioManager() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    const activeCues = new Set();
    const cueTimes = new Map();
    const CUE_LIMIT = 8;
    let audioContext = null;
    let masterGain = null;
    let rotorGain = null;
    let couplingGain = null;
    let rotorVoice = null;
    let couplingVoice = null;
    let ambienceOscillators = [];
    let enabled = false;
    let lastAmbienceUpdate = -Infinity;
    let lastCueResult = null;

    function updateControl() {
      if (!audioToggleButton) return;
      if (!AudioContextClass) {
        audioToggleButton.textContent = "AUDIO N/A";
        audioToggleButton.setAttribute("aria-label", "Audio is unavailable in this browser");
        audioToggleButton.setAttribute("aria-pressed", "false");
        audioToggleButton.disabled = true;
        return;
      }
      audioToggleButton.textContent = enabled ? "SOUND ON" : "SOUND OFF";
      audioToggleButton.setAttribute("aria-label", enabled ? "Mute sound" : "Enable sound");
      audioToggleButton.setAttribute("aria-pressed", String(enabled));
    }

    function setParam(param, value, time = 0.08) {
      if (!param || !audioContext) return;
      const now = audioContext.currentTime;
      try {
        param.cancelScheduledValues(now);
        param.setTargetAtTime(value, now, time);
      } catch (_error) {
        param.value = value;
      }
    }

    function createPersistentOscillator(frequency, type, volume) {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      gain.gain.value = volume;
      oscillator.connect(gain);
      gain.connect(masterGain);
      oscillator.start();
      return { oscillator, gain };
    }

    function createGraph() {
      if (audioContext || !AudioContextClass) return Boolean(audioContext);
      try {
        audioContext = new AudioContextClass();
        masterGain = audioContext.createGain();
        masterGain.gain.value = 0;
        masterGain.connect(audioContext.destination);
        // Low, quiet partials suggest a large room and rotating machinery.
        ambienceOscillators = [
          createPersistentOscillator(43, "sine", 0.12),
          createPersistentOscillator(64, "triangle", 0.035),
        ];
        rotorVoice = createPersistentOscillator(78, "sawtooth", 0);
        couplingVoice = createPersistentOscillator(121, "triangle", 0);
        rotorGain = rotorVoice.gain;
        couplingGain = couplingVoice.gain;
        return true;
      } catch (_error) {
        audioContext = null;
        masterGain = null;
        updateControl();
        return false;
      }
    }

    function resumeFromGesture() {
      if (!enabled || !createGraph() || !pageVisible) return;
      if (audioContext.state !== "running") {
        const resumeResult = audioContext.resume?.();
        if (resumeResult?.catch) resumeResult.catch(() => {});
      }
      setParam(masterGain.gain, 0.48, 0.18);
    }

    function suspend() {
      if (!audioContext || audioContext.state === "closed") return;
      if (masterGain) masterGain.gain.value = 0;
      const suspendResult = audioContext.suspend?.();
      if (suspendResult?.catch) suspendResult.catch(() => {});
    }

    function playNote(frequency, endFrequency, duration, type, level, offset = 0) {
      if (!audioContext || !enabled || audioContext.state !== "running" || activeCues.size >= CUE_LIMIT) return;
      const now = audioContext.currentTime + offset;
      const oscillator = audioContext.createOscillator();
      const envelope = audioContext.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(Math.max(20, frequency), now);
      if (endFrequency > 0) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
      envelope.gain.setValueAtTime(0.0001, now);
      envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), now + Math.min(0.025, duration * 0.2));
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      oscillator.connect(envelope);
      envelope.connect(masterGain);
      activeCues.add(oscillator);
      oscillator.onended = () => {
        activeCues.delete(oscillator);
        oscillator.disconnect();
        envelope.disconnect();
      };
      oscillator.start(now);
      oscillator.stop(now + duration + 0.015);
    }

    function playCue(key, notes, cooldown = 0.12) {
      if (!enabled || !audioContext || audioContext.state !== "running") return;
      const now = audioContext.currentTime;
      if (now - (cueTimes.get(key) ?? -Infinity) < cooldown) return;
      cueTimes.set(key, now);
      notes.forEach((note) => playNote(...note));
    }

    function pitchChange(direction, rotorIndex) {
      const base = 310 + rotorIndex * 52;
      playCue(`pitch-${rotorIndex}`, [[direction > 0 ? base : base + 95, direction > 0 ? base + 95 : base, 0.11, "triangle", 0.12]], 0.045);
    }

    function warning(state, rotorIndex) {
      const redline = state === "REDLINE";
      const base = redline ? 740 : 510;
      playCue(`warning-${rotorIndex}`, [[base, base * 0.88, redline ? 0.19 : 0.13, "sine", redline ? 0.18 : 0.11]], 0.5);
    }

    function criticalFailure() {
      playCue("critical", [[620, 150, 0.55, "sawtooth", 0.2]], 1);
    }

    function result(outcome) {
      if (lastCueResult === outcome) return;
      lastCueResult = outcome;
      if (outcome === "VICTORY") {
        playCue("result", [
          [392, 523, 0.34, "triangle", 0.16, 0],
          [523, 784, 0.48, "sine", 0.13, 0.12],
        ], 0);
      } else {
        playCue("result", [
          [196, 82, 0.5, "sawtooth", 0.19, 0],
          [146, 55, 0.68, "triangle", 0.13, 0.12],
        ], 0);
      }
    }

    function tideReversal(direction) {
      const first = direction === "FLOOD" ? 360 : 310;
      playCue("tide", [[first, first * 1.5, 0.28, "sine", 0.12]], 0.3);
    }

    function dampenerPhase(phase) {
      if (phase === "WARNING") playCue("dampener", [[590, 670, 0.22, "sine", 0.1]], 0.2);
      if (phase === "ACTIVE") playCue("dampener", [[220, 110, 0.34, "sawtooth", 0.14]], 0.2);
      if (phase === "RECOVERY") playCue("dampener", [[250, 390, 0.32, "triangle", 0.1]], 0.2);
    }

    function updateGameplay(activeRotors, links) {
      if (!enabled || !audioContext || audioContext.state !== "running" || !activeRotors.length) return;
      const now = audioContext.currentTime;
      if (now - lastAmbienceUpdate < 0.1) return;
      lastAmbienceUpdate = now;
      const averageRpm = activeRotors.reduce((sum, rotor) => sum + rotor.rpm, 0) / activeRotors.length;
      const averagePitch = 48 + Math.min(155, averageRpm * 0.085);
      ambienceOscillators[0].oscillator.frequency.setTargetAtTime(averagePitch, now, 0.14);
      ambienceOscillators[1].oscillator.frequency.setTargetAtTime(averagePitch * 1.51, now, 0.16);
      const danger = activeRotors.reduce((sum, rotor) => sum + (rotor.warningState === "REDLINE" ? 1.4 : rotor.warningState === "WARNING" ? 0.65 : 0), 0);
      setParam(rotorGain.gain, Math.min(0.12, averageRpm / 1800 * 0.045 + danger * 0.012), 0.16);
      const transfer = links.reduce((sum, link) => sum + Math.abs(link.torque), 0);
      setParam(couplingGain.gain, Math.min(0.075, transfer / Math.max(1, links.length) * 0.0018), 0.2);
    }

    function resetEffects() {
      activeCues.forEach((oscillator) => {
        try { oscillator.stop(); } catch (_error) { /* already ended */ }
      });
      if (rotorGain) rotorGain.gain.value = 0;
      if (couplingGain) couplingGain.gain.value = 0;
      lastCueResult = null;
      cueTimes.clear();
    }

    function onStateChange(previous, next) {
      if (next === "PAUSED" || next === "MENU" || next === "INSTRUCTIONS") {
        suspend();
        return;
      }
      if (next === "PLAYING") {
        resumeFromGesture();
        return;
      }
      if (next === "VICTORY" || next === "DEFEAT") {
        if (rotorGain) setParam(rotorGain.gain, 0, 0.1);
        if (couplingGain) setParam(couplingGain.gain, 0, 0.1);
        result(next);
      }
    }

    if (audioToggleButton) {
      if (!AudioContextClass) {
        updateControl();
      } else {
        audioToggleButton.addEventListener("click", () => {
          enabled = !enabled;
          updateControl();
          if (enabled) resumeFromGesture();
          else suspend();
        });
        updateControl();
      }
    }

    return {
      userGesture: resumeFromGesture,
      suspend,
      onStateChange,
      resetEffects,
      updateGameplay,
      pitchChange,
      warning,
      criticalFailure,
      tideReversal,
      dampenerPhase,
    };
  }

  function createFreshSessionState() {
    return {
      level: selectedLevel,
      tide: { direction: "EBB", phaseElapsed: 0, torque: 0 },
      dampener: {
        elapsed: 0,
        phase: "IDLE",
        phaseRemaining: DAMPENER_CONFIG.cycleDuration - DAMPENER_CONFIG.warningDuration - DAMPENER_CONFIG.activeDuration - DAMPENER_CONFIG.recoveryDuration,
        intensity: 0,
        eventIndex: 0,
        affectedNodes: DAMPENER_CONFIG.affectedNodePatterns[0],
      },
      levelOne: createLevelRun(LEVEL_ONE_CONFIG),
      levelTwo: createLevelRun(LEVEL_TWO_CONFIG),
    };
  }

  function createLevelRun(config) {
    return { timeRemaining: config.countdownSeconds, objectiveProgress: 0, score: 0, result: null };
  }

  function getActiveRotors() {
    return sessionState.level === 2 ? levelTwoRotors : levelOneRotors;
  }

  function getActiveLevelConfig() {
    return sessionState.level === 2 ? LEVEL_TWO_CONFIG : LEVEL_ONE_CONFIG;
  }

  function getActiveLevelRun() {
    return sessionState.level === 2 ? sessionState.levelTwo : sessionState.levelOne;
  }

  function clearTransientInput() {
    pressedKeys.clear();
    pointerIsDown = false;
  }

  function selectLevel(level) {
    if (gameState !== STATES.MENU || (level !== 1 && level !== 2) || selectedLevel === level) return false;
    selectedLevel = level;
    resetSession();
    updateStatePresentation();
    renderScene();
    return true;
  }

  function resetSession() {
    clearTransientInput();
    audioManager.resetEffects();
    lastAnnouncedObjectiveStep = 0;
    sessionState = createFreshSessionState();
    rotors.forEach((rotor) => {
      rotor.rpm = rotor.initialRpm;
      rotor.pitchHz = PITCH_SETTINGS.defaultHz;
      rotor.appliedPitchHz = PITCH_SETTINGS.defaultHz;
      rotor.visualPitchHz = PITCH_SETTINGS.defaultHz;
      rotor.pitchFeedbackDirection = 0;
      rotor.pitchFeedbackRemaining = 0;
      rotor.warningState = "SAFE";
      rotor.dangerPercent = 0;
      rotor.warningPulseTime = 0;
      rotor.warningPulse = 0;
    });
    selectedRotorIndex = 0;
    couplingState.links.forEach((link) => {
      link.relativeTwist = 0;
      link.torque = 0;
      link.speedDifference = 0;
    });
    if (sessionState.level === 2) flywheelAngles[2] = Math.PI / 4;
  }

  function refreshCanvasAccessibleLabel() {
    const level = gameState === STATES.MENU || gameState === STATES.INSTRUCTIONS ? selectedLevel : sessionState.level;
    const config = level === 2 ? LEVEL_TWO_CONFIG : LEVEL_ONE_CONFIG;
    const run = level === 2 ? sessionState.levelTwo : sessionState.levelOne;
    const nodeSummary = getActiveRotors().map((rotor, index) =>
      `flywheel ${index + 1}: ${Math.round(rotor.rpm)} RPM, pitch ${Math.round(rotor.pitchHz)} hertz, ${rotor.warningState.toLowerCase()}${index === selectedRotorIndex ? ", selected" : ""}`,
    ).join(". ");
    const levelInfo = level === 2
      ? `Safe band ${LEVEL_TWO_CONFIG.minimumSafeRpm} to ${LEVEL_TWO_ROTOR_CONFIG.safeRpm} RPM. ${sessionState.tide.direction} current, reversing in ${Math.max(0, getTidePhaseDuration(sessionState.tide.direction) - sessionState.tide.phaseElapsed).toFixed(1)} seconds. Dampener ${sessionState.dampener.phase.toLowerCase()}, phase changes in ${sessionState.dampener.phaseRemaining.toFixed(1)} seconds. ${sessionState.dampener.phase === "IDLE" ? "" : `Affected flywheels ${sessionState.dampener.affectedNodes.map((index) => index + 1).join(", ")}.`}`
      : "Safe range: left flywheel 120 to 1200 RPM, right 120 to 1150 RPM. Tide and dampener hazards are inactive.";
    const resultText = run.result ? `Result: ${run.result.outcome.toLowerCase()}. ${run.result.message} Final score ${Math.floor(run.result.score)}.` : "";
    const stateText = gameState === STATES.MENU
      ? `Menu. Level ${selectedLevel} selected. Choose a level, start, or open instructions.`
      : gameState === STATES.INSTRUCTIONS
        ? `Instructions for Level ${selectedLevel}. Use number keys to select flywheels and the Up and Down arrows to tune pitch.`
        : `${gameState.toLowerCase()} Level ${level}. Objective ${run.objectiveProgress.toFixed(1)} of ${config.objectiveSeconds} seconds. Time remaining ${run.timeRemaining.toFixed(1)} seconds. Score ${Math.floor(run.score)}.`;
    canvas.setAttribute("aria-label", `${stateText} ${levelInfo} ${nodeSummary} ${resultText}`.trim());
  }

  function announceStatus(message) {
    status.textContent = message;
    refreshCanvasAccessibleLabel();
  }

  function updateStatePresentation() {
    const presentation = STATE_PRESENTATION[gameState];
    if (menuPanelCopy) {
      menuPanelCopy.textContent = selectedLevel === 2
        ? "Level 2: stabilize three coupled flywheels inside 400-1000 RPM for 30 continuous seconds. Respond to 18-second ebb/flood reversals and warned dampener events before the 75-second limit."
        : "Level 1: stabilize two coupled flywheels inside their safe RPM bands for 30 continuous seconds. No tide or dampener hazards; 90-second limit.";
    }
    if (instructionObjective) {
      instructionObjective.textContent = selectedLevel === 2
        ? `Level 2: keep all three flywheels between ${LEVEL_TWO_CONFIG.minimumSafeRpm} and ${LEVEL_TWO_ROTOR_CONFIG.safeRpm} RPM continuously for ${LEVEL_TWO_CONFIG.objectiveSeconds} seconds. Complete it before ${LEVEL_TWO_CONFIG.countdownSeconds} seconds.`
        : `Level 1: keep the left flywheel between 120 and 1200 RPM and the right between 120 and 1150 RPM for ${LEVEL_ONE_CONFIG.objectiveSeconds} continuous seconds. Complete it before ${LEVEL_ONE_CONFIG.countdownSeconds} seconds.`;
    }
    if (instructionControlKeys?.length >= 2) {
      instructionControlKeys[0].textContent = "Up / Down arrows";
      instructionControlKeys[1].textContent = selectedLevel === 2 ? "1 / 2 / 3" : "1 / 2";
    }
    if (nodeSelectionKeys) nodeSelectionKeys.textContent = selectedLevel === 2 ? "1 / 2 / 3" : "1 / 2";
    if (levelOneSelectButton) {
      levelOneSelectButton.setAttribute("aria-pressed", String(selectedLevel === 1));
      const label = levelOneSelectButton.querySelector(".level-option-state");
      if (label) label.textContent = selectedLevel === 1 ? "SELECTED" : "INTRO";
    }
    if (levelTwoSelectButton) {
      levelTwoSelectButton.setAttribute("aria-pressed", String(selectedLevel === 2));
      const label = levelTwoSelectButton.querySelector(".level-option-state");
      if (label) label.textContent = selectedLevel === 2 ? "SELECTED" : "ADVANCED";
    }
    if (instructionsNote) {
      instructionsNote.textContent = selectedLevel === 2
        ? "Pitch ranges from 220 to 880 Hz; higher pitch increases drive torque. The shaft transfers torque between neighbors. EBB and FLOOD reverse every 18 seconds. Dampeners warn 3.5 seconds ahead and identify affected flywheels on the HUD."
        : "Pitch ranges from 220 to 880 Hz; higher pitch increases drive torque and lower pitch reduces it. The shaft transfers torque between both flywheels. Level 1 has no tide or dampener hazards.";
    }
    if (playingPanelCopy) {
      playingPanelCopy.textContent = sessionState.level === 2
        ? `Level 2 objective: hold all three nodes between ${LEVEL_TWO_CONFIG.minimumSafeRpm} and ${LEVEL_TWO_ROTOR_CONFIG.safeRpm} RPM for ${LEVEL_TWO_CONFIG.objectiveSeconds} continuous seconds. Govern all three pitches through ebb/flood currents and off-beat dampener windows before the ${LEVEL_TWO_CONFIG.countdownSeconds}-second timer expires.`
        : `Level 1 objective: keep both flywheels in their safe RPM bands for ${LEVEL_ONE_CONFIG.objectiveSeconds} continuous seconds before the ${LEVEL_ONE_CONFIG.countdownSeconds}-second timer expires. Tide and dampeners are inactive.`;
    }
    statePanels.forEach((panel) => {
      panel.hidden = panel.dataset.gameState !== gameState;
    });
    if (pauseGameButton) pauseGameButton.hidden = gameState !== STATES.PLAYING;
    sceneIndexState.textContent = `/ ${gameState}`;
    const activeRun = getActiveLevelRun();
    const activeResult = activeRun.result;
    const hasLevelResult = Boolean(activeResult);
    sceneStateLabel.textContent = hasLevelResult && gameState === STATES.VICTORY ? "RELAY COMPLETE"
      : hasLevelResult && gameState === STATES.DEFEAT ? "RELAY FAILED" : presentation.label;
    sceneCaptionTitle.textContent = hasLevelResult && gameState === STATES.VICTORY ? `LEVEL ${sessionState.level} VICTORY`
      : hasLevelResult && gameState === STATES.DEFEAT ? `LEVEL ${sessionState.level} DEFEAT` : presentation.caption;
    sceneCaptionDetail.textContent = hasLevelResult
      ? `FINAL SCORE ${Math.floor(activeResult.score)}`
      : gameState === STATES.INSTRUCTIONS
        ? `${selectedLevel === 2 ? "1 / 2 / 3" : "1 / 2"} SELECT  ·  ARROWS TUNE`
        : presentation.detail;
    const stateMessages = {
      MENU: `Main menu. Level ${selectedLevel} selected. Choose a level button or press 1 or 2, then start a session.`,
      INSTRUCTIONS: selectedLevel === 2
        ? "Instructions. Select a flywheel with 1, 2 or 3, then tune with Up or Down. Keep each between 400 and 1000 RPM through currents and dampeners."
        : "Instructions. Select a flywheel with 1 or 2, then tune with Up or Down. Keep both inside their safe RPM bands.",
      PLAYING: sessionState.level === 2
        ? "Level 2 active. Three coupled flywheels. Watch the safe band, tide direction, dampener phase, and affected flywheel numbers."
        : "Level 1 active. Two coupled flywheels. Watch both RPM gauges and keep them in their safe bands.",
      PAUSED: "Session paused. State is preserved until resumed.",
      VICTORY: hasLevelResult ? `Level ${sessionState.level} complete. ${activeResult.message} Final score: ${Math.floor(activeResult.score)}.`
        : "Development test victory presentation. No gameplay objective triggered this state.",
      DEFEAT: hasLevelResult ? `Level ${sessionState.level} failed. ${activeResult.message} Final score: ${Math.floor(activeResult.score)}.`
        : "Development test defeat presentation. No gameplay failure triggered this state.",
    };
    status.textContent = stateMessages[gameState];
    refreshCanvasAccessibleLabel();

    if (victoryPanelTitle && victoryPanelCopy) {
      victoryPanelTitle.textContent = hasLevelResult ? `Level ${sessionState.level} relay stabilized.` : "Victory presentation.";
      victoryPanelCopy.textContent = hasLevelResult
        ? `${activeResult.message} Final score: ${Math.floor(activeResult.score)}.`
        : "No victory objective is active yet. This screen is reserved for controlled development and test transitions.";
    }
    if (defeatPanelTitle && defeatPanelCopy) {
      defeatPanelTitle.textContent = hasLevelResult ? `Level ${sessionState.level} relay lost.` : "Defeat presentation.";
      defeatPanelCopy.textContent = hasLevelResult
        ? `${activeResult.message} Final score: ${Math.floor(activeResult.score)}.`
        : "No defeat trigger is active yet. Failure conditions will be added with the machine simulation.";
    }
  }

  function transitionTo(nextState) {
    if (!Object.values(STATES).includes(nextState) || !TRANSITIONS[gameState].has(nextState)) return false;

    const previousState = gameState;
    if (nextState === STATES.PLAYING && previousState !== STATES.PAUSED) resetSession();
    else clearTransientInput();
    if (nextState === STATES.MENU) resetSession();

    gameState = nextState;
    audioManager.onStateChange(previousState, nextState);
    updateStatePresentation();
    renderScene();

    if (gameState === STATES.PLAYING) {
      canvas.focus({ preventScroll: true });
    } else {
      const activePanel = statePanels.find((panel) => panel.dataset.gameState === gameState);
      const focusTarget = activePanel?.querySelector("[data-autofocus]");
      if (focusTarget) focusTarget.focus({ preventScroll: true });
    }
    return true;
  }

  function bindButton(id, action) {
    const button = document.getElementById(id);
    if (button) button.addEventListener("click", (event) => {
      audioManager.userGesture();
      action(event);
    });
  }

  bindButton("start-game-button", () => transitionTo(STATES.PLAYING));
  bindButton("select-level-one-button", () => selectLevel(1));
  bindButton("select-level-two-button", () => selectLevel(2));
  bindButton("open-instructions-button", () => transitionTo(STATES.INSTRUCTIONS));
  bindButton("instructions-menu-button", () => transitionTo(STATES.MENU));
  bindButton("pause-game-button", () => transitionTo(STATES.PAUSED));
  bindButton("resume-game-button", () => transitionTo(STATES.PLAYING));
  bindButton("paused-menu-button", () => transitionTo(STATES.MENU));
  bindButton("victory-restart-button", () => transitionTo(STATES.PLAYING));
  bindButton("victory-menu-button", () => transitionTo(STATES.MENU));
  bindButton("defeat-restart-button", () => transitionTo(STATES.PLAYING));
  bindButton("defeat-menu-button", () => transitionTo(STATES.MENU));

  // Canvas sizing: CSS pixels for layout, capped DPR for sharp rendering.
  function resizeCanvas() {
    const bounds = stage.getBoundingClientRect();
    const nextWidth = Math.max(1, bounds.width);
    const nextHeight = Math.max(1, bounds.height);
    const nextRatio = Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO);
    const pixelWidth = Math.round(nextWidth * nextRatio);
    const pixelHeight = Math.round(nextHeight * nextRatio);
    const changed = nextWidth !== sceneWidth || nextHeight !== sceneHeight || nextRatio !== devicePixelRatio;

    sceneWidth = nextWidth;
    sceneHeight = nextHeight;
    devicePixelRatio = nextRatio;

    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);

    if (changed) renderScene();
  }

  function clampRotorRpm(rpm, rotor) {
    if (!Number.isFinite(rpm)) return ROTOR_LIMITS.minimumRpm;
    return Math.min(rotor.redlineRpm, Math.max(ROTOR_LIMITS.minimumRpm, rpm));
  }

  function getRotorSafeMaximum(rotor) {
    return sessionState.level === 2 ? LEVEL_TWO_ROTOR_CONFIG.safeRpm : rotor.safeRpm;
  }

  function getRotorWarningThreshold(rotor) {
    return sessionState.level === 2 ? LEVEL_TWO_ROTOR_CONFIG.warningRpm : rotor.warningRpm;
  }

  function getRotorDanger(rpm, rotor) {
    const safeRpm = Math.min(rotor.redlineRpm, Math.max(ROTOR_LIMITS.minimumRpm, getRotorSafeMaximum(rotor)));
    const warningRpm = Math.min(rotor.redlineRpm, Math.max(safeRpm, getRotorWarningThreshold(rotor)));
    const levelConfig = getActiveLevelConfig();
    const minimumSafeRpm = Math.min(safeRpm, Math.max(ROTOR_LIMITS.minimumRpm, levelConfig.minimumSafeRpm ?? ROTOR_LIMITS.minimumRpm));
    const minimumWarningRpm = Math.max(minimumSafeRpm, Math.min(safeRpm, levelConfig.minimumWarningRpm ?? minimumSafeRpm));
    const boundedRpm = clampRotorRpm(rpm, rotor);
    const lowSpeedDanger = boundedRpm <= minimumWarningRpm && minimumWarningRpm > ROTOR_LIMITS.minimumRpm;
    const dangerPercent = Math.round(Math.min(100, Math.max(0, lowSpeedDanger
      ? ((minimumWarningRpm - boundedRpm) / Math.max(1, minimumWarningRpm - minimumSafeRpm)) * 100
      : ((boundedRpm - safeRpm) / Math.max(1, rotor.redlineRpm - safeRpm)) * 100,
    )));
    const state = rpm >= rotor.redlineRpm ? "REDLINE"
      : rpm >= warningRpm ? "WARNING"
        : lowSpeedDanger ? "UNDERSPEED" : "SAFE";
    return { state, dangerPercent, minimumSafeRpm, minimumWarningRpm, safeRpm, warningRpm, redlineRpm: rotor.redlineRpm };
  }

  // Positive torque accelerates the left rotor and applies the same negative torque to the right.
  function calculateCouplingTorque(leftRpm, rightRpm, relativeTwist) {
    if (![leftRpm, rightRpm, relativeTwist].every(Number.isFinite)) return 0;
    const relativeSpeed = rightRpm - leftRpm;
    return COUPLING_CONFIG.stiffness * relativeTwist + COUPLING_CONFIG.damping * relativeSpeed;
  }

  function getTidePhaseDuration(direction) {
    return direction === "EBB" ? TIDE_CONFIG.ebbDuration : TIDE_CONFIG.floodDuration;
  }

  function updateTideCurrent(deltaTime) {
    const tide = sessionState.tide;
    if (sessionState.level !== 2 || !Number.isFinite(deltaTime) || deltaTime <= 0) return 0;

    const previousDirection = tide.direction;
    tide.phaseElapsed += deltaTime;
    while (tide.phaseElapsed >= getTidePhaseDuration(tide.direction)) {
      tide.phaseElapsed -= getTidePhaseDuration(tide.direction);
      tide.direction = tide.direction === "EBB" ? "FLOOD" : "EBB";
    }
    if (tide.direction !== previousDirection) {
      audioManager.tideReversal(tide.direction);
      announceStatus(`Current reversed. ${tide.direction} is now flowing; the next reversal is in ${getTidePhaseDuration(tide.direction)} seconds.`);
    }

    const targetTorque = tide.direction === "EBB" ? -TIDE_CONFIG.torque : TIDE_CONFIG.torque;
    const blend = 1 - Math.exp(-TIDE_CONFIG.reversalResponse * deltaTime);
    tide.torque += (targetTorque - tide.torque) * blend;
    return Number.isFinite(tide.torque) ? tide.torque : 0;
  }

  function smoothstep(value) {
    const clamped = Math.min(1, Math.max(0, value));
    return clamped * clamped * (3 - 2 * clamped);
  }

  function updateDampenerCycle(deltaTime) {
    if (sessionState.level !== 2 || !Number.isFinite(deltaTime) || deltaTime <= 0) return 0;

    const dampener = sessionState.dampener;
    const previousPhase = dampener.phase;
    dampener.elapsed += deltaTime;
    const cycleIndex = Math.floor(dampener.elapsed / DAMPENER_CONFIG.cycleDuration);
    const cycleTime = dampener.elapsed - cycleIndex * DAMPENER_CONFIG.cycleDuration;
    const warningStart = DAMPENER_CONFIG.cycleDuration - DAMPENER_CONFIG.warningDuration - DAMPENER_CONFIG.activeDuration - DAMPENER_CONFIG.recoveryDuration;
    const activeStart = warningStart + DAMPENER_CONFIG.warningDuration;
    const recoveryStart = activeStart + DAMPENER_CONFIG.activeDuration;
    dampener.eventIndex = cycleIndex;
    dampener.affectedNodes = DAMPENER_CONFIG.affectedNodePatterns[cycleIndex % DAMPENER_CONFIG.affectedNodePatterns.length];

    if (cycleTime < warningStart) {
      dampener.phase = "IDLE";
      dampener.phaseRemaining = warningStart - cycleTime;
      dampener.intensity = 0;
    } else if (cycleTime < activeStart) {
      dampener.phase = "WARNING";
      dampener.phaseRemaining = activeStart - cycleTime;
      dampener.intensity = 0;
    } else if (cycleTime < recoveryStart) {
      dampener.phase = "ACTIVE";
      const activeElapsed = cycleTime - activeStart;
      const activeRemaining = DAMPENER_CONFIG.activeDuration - activeElapsed;
      const fadeIn = smoothstep(activeElapsed / DAMPENER_CONFIG.rampDuration);
      const fadeOut = smoothstep(activeRemaining / DAMPENER_CONFIG.rampDuration);
      dampener.phaseRemaining = activeRemaining;
      dampener.intensity = fadeIn * fadeOut;
    } else {
      dampener.phase = "RECOVERY";
      dampener.phaseRemaining = DAMPENER_CONFIG.cycleDuration - cycleTime;
      dampener.intensity = 0;
    }

    if (dampener.phase !== previousPhase) {
      audioManager.dampenerPhase(dampener.phase);
      if (dampener.phase !== "IDLE") {
        const affected = dampener.affectedNodes.map((index) => index + 1).join(", ");
        announceStatus(`Dampener ${dampener.phase.toLowerCase()}. Affected flywheel${dampener.affectedNodes.length === 1 ? "" : "s"}: ${affected}.`);
      }
    }

    return dampener.intensity;
  }

  function getDampenerTorques(activeRotors, intensity) {
    if (sessionState.level !== 2 || intensity <= 0) return activeRotors.map(() => 0);
    const affected = sessionState.dampener.affectedNodes;
    return activeRotors.map((rotor, index) => affected.includes(index)
      ? -Math.sign(rotor.rpm || 1) * DAMPENER_CONFIG.disturbanceTorque * intensity
      : 0,
    );
  }

  function evaluateCoupledDerivative(state, driveTorques, activeRotors, tideTorque = 0, dampenerTorques = []) {
    const rotorCount = activeRotors.length;
    const rpms = activeRotors.map((rotor, index) => clampRotorRpm(state[index], rotor));
    const torques = activeRotors.map((rotor, index) =>
      (Number.isFinite(driveTorques[index]) ? driveTorques[index] : 0) +
      (Number.isFinite(tideTorque) ? tideTorque : 0) - rotor.resistance * rpms[index],
    );
    activeRotors.forEach((_, index) => {
      torques[index] += Number.isFinite(dampenerTorques[index]) ? dampenerTorques[index] : 0;
    });
    const linkTorques = [];

    for (let index = 0; index < rotorCount - 1; index += 1) {
      const relativeTwist = Number.isFinite(state[rotorCount + index]) ? state[rotorCount + index] : 0;
      const torque = calculateCouplingTorque(rpms[index], rpms[index + 1], relativeTwist);
      linkTorques.push(torque);
      torques[index] += torque;
      torques[index + 1] -= torque;
    }

    const rpmDerivatives = torques.map((torque, index) => torque / activeRotors[index].inertia);
    const twistDerivatives = linkTorques.map((_, index) => rpms[index + 1] - rpms[index]);
    return [...rpmDerivatives, ...twistDerivatives];
  }

  function addScaledDerivative(state, derivative, scale) {
    return state.map((value, index) => value + derivative[index] * scale);
  }

  // RK4 integrates every active rotor and adjacent shaft link as one coupled system.
  function integrateCoupledStep(state, deltaTime, driveTorques, activeRotors, tideTorque = 0, dampenerTorques = []) {
    const rotorCount = activeRotors.length;
    const safeState = [
      ...activeRotors.map((rotor, index) => clampRotorRpm(state[index], rotor)),
      ...state.slice(rotorCount).map((twist) => Number.isFinite(twist) ? twist : 0),
    ];
    if (!Number.isFinite(deltaTime) || deltaTime <= 0) return safeState;
    const safeDriveTorques = activeRotors.map((_, index) => Number.isFinite(driveTorques[index]) ? driveTorques[index] : 0);
    const safeDampenerTorques = activeRotors.map((_, index) => Number.isFinite(dampenerTorques[index]) ? dampenerTorques[index] : 0);
    const safeTideTorque = Number.isFinite(tideTorque) ? tideTorque : 0;
    const k1 = evaluateCoupledDerivative(safeState, safeDriveTorques, activeRotors, safeTideTorque, safeDampenerTorques);
    const k2 = evaluateCoupledDerivative(addScaledDerivative(safeState, k1, deltaTime / 2), safeDriveTorques, activeRotors, safeTideTorque, safeDampenerTorques);
    const k3 = evaluateCoupledDerivative(addScaledDerivative(safeState, k2, deltaTime / 2), safeDriveTorques, activeRotors, safeTideTorque, safeDampenerTorques);
    const k4 = evaluateCoupledDerivative(addScaledDerivative(safeState, k3, deltaTime), safeDriveTorques, activeRotors, safeTideTorque, safeDampenerTorques);
    const result = safeState.map((value, index) => value + (deltaTime / 6) * (k1[index] + 2 * k2[index] + 2 * k3[index] + k4[index]));
    return [
      ...activeRotors.map((rotor, index) => clampRotorRpm(result[index], rotor)),
      ...result.slice(rotorCount).map((twist) => Number.isFinite(twist) ? twist : 0),
    ];
  }

  function getRpmGaugeProgress(rpm, rotor) {
    const range = rotor.redlineRpm - ROTOR_LIMITS.minimumRpm;
    return Math.min(1, Math.max(0, (clampRotorRpm(rpm, rotor) - ROTOR_LIMITS.minimumRpm) / range));
  }

  function updateRotorWarnings(deltaTime) {
    if (gameState !== STATES.PLAYING || deltaTime <= 0) return;

    const activeRotors = getActiveRotors();
    for (let index = 0; index < activeRotors.length; index += 1) {
      const rotor = activeRotors[index];
      const danger = getRotorDanger(rotor.rpm, rotor);
      const previousWarningState = rotor.warningState;
      rotor.warningState = danger.state;
      rotor.dangerPercent = danger.dangerPercent;
      if (danger.state !== previousWarningState && danger.state !== "SAFE") {
        audioManager.warning(danger.state, index);
        const warningDescription = danger.state === "UNDERSPEED" ? "low RPM warning" : danger.state === "REDLINE" ? "redline" : "high RPM warning";
        announceStatus(`Flywheel ${index + 1} at ${Math.round(rotor.rpm)} RPM: ${warningDescription}. Adjust pitch to recover.`);
      } else if (danger.state === "SAFE" && previousWarningState !== "SAFE") {
        announceStatus(`Flywheel ${index + 1} recovered to its safe RPM range at ${Math.round(rotor.rpm)} RPM.`);
      }
      if (danger.state === "SAFE") {
        rotor.warningPulseTime = 0;
        rotor.warningPulse = 0;
        continue;
      }

      rotor.warningPulseTime = (rotor.warningPulseTime + deltaTime) % (Math.PI * 2);
      if (prefersReducedMotion) {
        rotor.warningPulseTime = 0;
        rotor.warningPulse = 0.5;
        continue;
      }
      const pulseStrength = danger.state === "REDLINE" ? 0.12 : 0.06;
      rotor.warningPulse = 0.78 + Math.sin(rotor.warningPulseTime * 1.8) * pulseStrength;
    }
  }

  function updateRotorPhysics(deltaTime) {
    if (!Number.isFinite(deltaTime) || deltaTime <= 0) return;
    const activeRotors = getActiveRotors();
    const activeLinks = sessionState.level === 2 ? levelTwoLinks : levelOneLinks;
    const levelConfig = getActiveLevelConfig();
    const stepCount = Math.max(1, Math.ceil(deltaTime / COUPLING_CONFIG.maximumStep));
    const stepTime = deltaTime / stepCount;
    let criticalFailureRotorIndex = -1;

    for (let step = 0; step < stepCount; step += 1) {
      activeRotors.forEach((rotor) => {
        const torqueBlend = 1 - Math.exp(-PITCH_SETTINGS.torqueResponse * stepTime);
        const malletBlend = 1 - Math.exp(-PITCH_SETTINGS.malletResponse * stepTime);
        rotor.appliedPitchHz += (rotor.pitchHz - rotor.appliedPitchHz) * torqueBlend;
        rotor.visualPitchHz += (rotor.pitchHz - rotor.visualPitchHz) * malletBlend;
        rotor.pitchFeedbackRemaining = Math.max(0, rotor.pitchFeedbackRemaining - stepTime);
      });

      const state = [
        ...activeRotors.map((rotor) => rotor.rpm),
        ...activeLinks.map((link) => link.relativeTwist),
      ];
      const driveTorques = activeRotors.map((rotor) => rotor.driveTorque * (rotor.appliedPitchHz / PITCH_SETTINGS.defaultHz));
      const tideTorque = updateTideCurrent(stepTime);
      const dampenerIntensity = updateDampenerCycle(stepTime);
      const dampenerTorques = getDampenerTorques(activeRotors, dampenerIntensity);
      const next = integrateCoupledStep(state, stepTime, driveTorques, activeRotors, tideTorque, dampenerTorques);
      activeRotors.forEach((rotor, index) => { rotor.rpm = clampRotorRpm(next[index], rotor); });
      activeLinks.forEach((link, index) => { link.relativeTwist = next[activeRotors.length + index]; });
      criticalFailureRotorIndex = activeRotors.findIndex((rotor) => rotor.rpm >= levelConfig.criticalFailureRpm);
      if (criticalFailureRotorIndex >= 0) break;
    }

    activeLinks.forEach((link, index) => {
      link.speedDifference = activeRotors[index + 1].rpm - activeRotors[index].rpm;
      link.torque = calculateCouplingTorque(activeRotors[index].rpm, activeRotors[index + 1].rpm, link.relativeTwist);
    });
    updateRotorWarnings(deltaTime);
    if (criticalFailureRotorIndex >= 0) {
      audioManager.criticalFailure();
      finishCurrentLevel("DEFEAT", `Node ${criticalFailureRotorIndex + 1} reached the critical limit of ${levelConfig.criticalFailureRpm} RPM.`);
    }
  }

  function finishCurrentLevel(outcome, message) {
    const run = getActiveLevelRun();
    if (run.result) return;
    run.result = { outcome, message, score: run.score };
    transitionTo(outcome === "VICTORY" ? STATES.VICTORY : STATES.DEFEAT);
  }

  function updateLevelObjective(deltaTime, level) {
    if (sessionState.level !== level || gameState !== STATES.PLAYING || !Number.isFinite(deltaTime) || deltaTime <= 0) return;
    const config = level === 2 ? LEVEL_TWO_CONFIG : LEVEL_ONE_CONFIG;
    const activeRotors = getActiveRotors();
    const run = getActiveLevelRun();
    if (run.result) return;

    const failedRotorIndex = activeRotors.findIndex((rotor) => rotor.rpm >= config.criticalFailureRpm);
    if (failedRotorIndex >= 0) {
      finishCurrentLevel("DEFEAT", `Node ${failedRotorIndex + 1} reached the critical limit of ${config.criticalFailureRpm} RPM.`);
      return;
    }

    const activeTime = Math.min(deltaTime, run.timeRemaining);
    run.timeRemaining = Math.max(0, run.timeRemaining - activeTime);
    if (run.timeRemaining <= 1e-6) run.timeRemaining = 0;
    const allSafe = activeRotors.every((rotor) =>
      Number.isFinite(rotor.rpm) && rotor.rpm >= config.minimumSafeRpm && rotor.rpm <= getRotorSafeMaximum(rotor),
    );

    if (allSafe) {
      run.objectiveProgress = Math.min(config.objectiveSeconds, run.objectiveProgress + activeTime);
      run.score += config.safeScorePerSecond * activeTime;
    } else {
      const interrupted = run.objectiveProgress > 0;
      run.objectiveProgress = 0;
      if (interrupted) {
        lastAnnouncedObjectiveStep = 0;
        announceStatus(`Level ${level} safe hold interrupted. Bring every flywheel back inside its safe RPM band to restart progress.`);
      }
    }

    if (allSafe) {
      const progressStep = Math.floor(run.objectiveProgress / 10) * 10;
      if (progressStep > lastAnnouncedObjectiveStep && progressStep < config.objectiveSeconds) {
        lastAnnouncedObjectiveStep = progressStep;
        announceStatus(`Level ${level} safe hold: ${progressStep} of ${config.objectiveSeconds} seconds.`);
      }
    }

    if (run.objectiveProgress >= config.objectiveSeconds - 1e-6) {
      run.objectiveProgress = config.objectiveSeconds;
      run.score = Math.round(run.score + config.completionBonus);
      finishCurrentLevel("VICTORY", level === 2
        ? "All three flywheels stayed in their safe RPM bands long enough to complete the relay."
        : "Both flywheels stayed in their safe RPM bands long enough to stabilize the relay.");
    } else if (run.timeRemaining <= 0) {
      finishCurrentLevel("DEFEAT", `The Level ${level} countdown expired before the relay was stabilized.`);
    }
  }

  function updateLevelOne(deltaTime) { updateLevelObjective(deltaTime, 1); }
  function updateLevelTwo(deltaTime) { updateLevelObjective(deltaTime, 2); }

  function adjustRotorPitch(rotorIndex, direction) {
    const rotor = getActiveRotors()[rotorIndex];
    if (!rotor || gameState !== STATES.PLAYING) return false;

    const previousPitch = rotor.pitchHz;
    const pitchMultiplier = 2 ** ((Math.sign(direction) * PITCH_SETTINGS.semitoneStep) / 12);
    rotor.pitchHz = Math.min(
      PITCH_SETTINGS.maximumHz,
      Math.max(PITCH_SETTINGS.minimumHz, previousPitch * pitchMultiplier),
    );
    if (rotor.pitchHz === previousPitch) return false;

    rotor.pitchFeedbackDirection = direction > 0 ? 1 : -1;
    rotor.pitchFeedbackRemaining = PITCH_SETTINGS.feedbackDuration;
    audioManager.pitchChange(direction, rotorIndex);
    renderScene();
    announceStatus(`Flywheel ${rotorIndex + 1} pitch ${direction > 0 ? "raised" : "lowered"} to ${Math.round(rotor.pitchHz)} hertz.`);
    return true;
  }

  function selectRotor(rotorIndex) {
    if (gameState !== STATES.PLAYING || !getActiveRotors()[rotorIndex] || selectedRotorIndex === rotorIndex) return false;
    selectedRotorIndex = rotorIndex;
    renderScene();
    announceStatus(`Flywheel ${rotorIndex + 1} selected. Current speed ${Math.round(rotors[rotorIndex].rpm)} RPM, pitch ${Math.round(rotors[rotorIndex].pitchHz)} hertz.`);
    return true;
  }

  // Scene rendering: amphitheater architecture and ambient light only.
  function drawBackdrop(width, height) {
    const background = context.createLinearGradient(0, 0, 0, height);
    background.addColorStop(0, "#16151a");
    background.addColorStop(0.48, "#101116");
    background.addColorStop(1, "#08090e");
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);

    const glow = context.createRadialGradient(width / 2, height * 0.37, 2, width / 2, height * 0.42, width * 0.58);
    glow.addColorStop(0, "rgba(172, 126, 76, 0.13)");
    glow.addColorStop(0.45, "rgba(95, 68, 51, 0.06)");
    glow.addColorStop(1, "rgba(9, 10, 16, 0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
  }

  function drawAcousticTiers(width, height) {
    const centerX = width / 2;
    const horizonY = height * 0.43;
    const compact = width < 560;
    const tierCount = compact ? 5 : 7;

    context.save();
    context.lineCap = "round";
    for (let index = tierCount; index >= 0; index -= 1) {
      const spread = 0.2 + index * (compact ? 0.14 : 0.125);
      const tierY = horizonY - index * height * 0.052;
      context.beginPath();
      context.ellipse(centerX, tierY, width * spread, height * (0.11 + index * 0.012), Math.PI, Math.PI, 0);
      context.strokeStyle = index % 2 === 0 ? "rgba(204, 175, 132, 0.25)" : "rgba(139, 126, 111, 0.16)";
      context.lineWidth = index === 0 ? 2 : 1;
      context.stroke();

      // Narrow horizontal seat bands give the tiers an architectural rhythm.
      context.beginPath();
      context.ellipse(centerX, tierY + 5, width * spread * 0.985, height * (0.11 + index * 0.012), Math.PI, Math.PI, 0);
      context.strokeStyle = "rgba(7, 8, 12, 0.72)";
      context.lineWidth = compact ? 4 : 6;
      context.stroke();
    }
    context.restore();
  }

  function drawSidePillars(width, height) {
    const compact = width < 560;
    const count = compact ? 3 : 5;
    const top = height * 0.19;
    const bottom = height * 0.76;

    context.save();
    for (let index = 0; index < count; index += 1) {
      const t = (index + 1) / (count + 1);
      const inset = width * (0.055 + t * 0.14);
      const pillarHeight = bottom - top * (0.65 + t * 0.35);
      [inset, width - inset].forEach((x) => {
        const pillarWidth = Math.max(3, width * (compact ? 0.009 : 0.006));
        const gradient = context.createLinearGradient(x, top, x + pillarWidth, top);
        gradient.addColorStop(0, "rgba(48, 43, 42, 0.12)");
        gradient.addColorStop(0.5, "rgba(194, 160, 113, 0.19)");
        gradient.addColorStop(1, "rgba(36, 34, 37, 0.12)");
        context.fillStyle = gradient;
        context.fillRect(x - pillarWidth / 2, top, pillarWidth, pillarHeight);
      });
    }
    context.restore();
  }

  function drawStageDais(width, height) {
    const centerX = width / 2;
    const horizonY = height * 0.55;
    const daisWidth = width * 0.3;
    const daisDepth = height * 0.12;

    context.save();
    context.beginPath();
    context.moveTo(centerX - daisWidth / 2, horizonY);
    context.lineTo(centerX + daisWidth / 2, horizonY);
    context.lineTo(centerX + daisWidth * 0.72, horizonY + daisDepth);
    context.lineTo(centerX - daisWidth * 0.72, horizonY + daisDepth);
    context.closePath();
    const surface = context.createLinearGradient(0, horizonY, 0, horizonY + daisDepth);
    surface.addColorStop(0, "#282326");
    surface.addColorStop(1, "#111116");
    context.fillStyle = surface;
    context.fill();
    context.strokeStyle = "rgba(204, 175, 132, 0.38)";
    context.lineWidth = 1;
    context.stroke();

    context.beginPath();
    context.ellipse(centerX, horizonY, daisWidth / 2, height * 0.035, 0, 0, Math.PI * 2);
    context.strokeStyle = "rgba(215, 183, 139, 0.42)";
    context.lineWidth = 1;
    context.stroke();
    context.restore();
  }

  function drawFloorPerspective(width, height) {
    const centerX = width / 2;
    const horizonY = height * 0.64;

    context.save();
    context.strokeStyle = "rgba(177, 151, 119, 0.09)";
    context.lineWidth = 1;
    for (let index = -6; index <= 6; index += 1) {
      context.beginPath();
      context.moveTo(centerX + index * width * 0.035, horizonY);
      context.lineTo(centerX + index * width * 0.22, height);
      context.stroke();
    }

    for (let index = 0; index < 5; index += 1) {
      const progress = (index + 1) / 6;
      const y = horizonY + (height - horizonY) * progress * progress;
      context.beginPath();
      context.ellipse(centerX, y, width * progress * 0.62, height * progress * 0.09, 0, 0, Math.PI * 2);
      context.strokeStyle = `rgba(177, 151, 119, ${0.035 + progress * 0.035})`;
      context.stroke();
    }
    context.restore();
  }

  function drawAmbientLight(width, height) {
    const pulse = prefersReducedMotion ? 0.5 : 0.5 + Math.sin(ambientTime * VISUAL_MOTION.ambientCycle) * 0.025;
    const centerX = width / 2;
    const light = context.createRadialGradient(centerX, height * 0.5, 0, centerX, height * 0.5, width * 0.24);
    light.addColorStop(0, `rgba(192, 143, 89, ${pulse * 0.08})`);
    light.addColorStop(1, "rgba(192, 143, 89, 0)");
    context.fillStyle = light;
    context.fillRect(0, 0, width, height);
  }

  // Level 1 keeps its original two-node framing; Level 2 spreads three nodes across the same Canvas.
  function getMachineLayout(width, height) {
    const activeRotors = getActiveRotors();
    const isThreeNode = activeRotors.length === 3;
    const radius = isThreeNode
      ? Math.max(15, Math.min(width * 0.095, height * 0.125))
      : Math.max(18, Math.min(width * 0.145, height * 0.18));
    const centerY = height * (isThreeNode ? 0.665 : 0.59);
    const nodeFractions = isThreeNode ? [0.17, 0.5, 0.83] : [0.29, 0.71];
    return {
      radius,
      centerY,
      nodes: activeRotors.map((rotor, index) => ({
        x: width * nodeFractions[index], y: centerY,
        label: `NODE ${String(index + 1).padStart(2, "0")}`,
        index: String(index + 1).padStart(2, "0"),
        ...rotor,
      })),
    };
  }

  function drawSelectionHighlight(node, radius, index) {
    const selected = index === selectedRotorIndex;
    context.save();
    context.beginPath();
    context.arc(node.x, node.y, radius * 1.075, 0, Math.PI * 2);
    context.strokeStyle = selected ? "rgba(231, 195, 128, 0.94)" : "rgba(143, 139, 132, 0.28)";
    context.lineWidth = selected ? Math.max(2, radius * 0.035) : Math.max(1, radius * 0.014);
    if (selected) {
      context.shadowColor = "rgba(215, 174, 104, 0.52)";
      context.shadowBlur = Math.max(4, radius * 0.16);
    }
    context.stroke();
    context.restore();
  }

  function drawWarningHighlight(node, radius, index) {
    const rotor = rotors[index];
    if (rotor.warningState === "SAFE") return;

    const redline = rotor.warningState === "REDLINE";
    const underspeed = rotor.warningState === "UNDERSPEED";
    context.save();
    context.globalAlpha = 0.2 + rotor.warningPulse * (redline ? 0.36 : 0.24);
    context.beginPath();
    context.arc(node.x, node.y, radius * (redline ? 1.15 : 1.12), 0, Math.PI * 2);
    context.strokeStyle = redline ? "#ec7568" : underspeed ? "#79b7cf" : "#e3ad5e";
    context.lineWidth = Math.max(2, radius * (redline ? 0.055 : 0.04));
    context.shadowColor = context.strokeStyle;
    context.shadowBlur = radius * (redline ? 0.2 : 0.12);
    context.stroke();
    context.restore();
  }

  function drawDampenerHighlight(node, radius, index) {
    if (sessionState.level !== 2) return;
    const dampener = sessionState.dampener;
    if (!dampener.affectedNodes.includes(index) || dampener.phase === "IDLE") return;

    const warning = dampener.phase === "WARNING";
    const active = dampener.phase === "ACTIVE";
    context.save();
    context.globalAlpha = active
      ? prefersReducedMotion ? 0.72 : 0.55 + dampener.intensity * 0.35
      : warning ? 0.78 : 0.4;
    context.beginPath();
    context.arc(node.x, node.y, radius * (active ? 1.22 : 1.18), 0, Math.PI * 2);
    context.strokeStyle = warning ? "#efc36f" : active ? "#ec786c" : "#a9c6d5";
    context.lineWidth = Math.max(2, radius * (active ? 0.06 : 0.045));
    context.setLineDash(warning || !active ? [Math.max(3, radius * 0.1), Math.max(2, radius * 0.055)] : []);
    context.shadowColor = context.strokeStyle;
    context.shadowBlur = radius * (active ? 0.2 : 0.12);
    context.stroke();
    context.restore();
  }

  function drawShaft(layout) {
    const shaftY = layout.centerY;
    const halfWidth = Math.max(5, layout.radius * 0.105);
    const gradient = context.createLinearGradient(0, shaftY - halfWidth, 0, shaftY + halfWidth);
    gradient.addColorStop(0, "#8b7d69");
    gradient.addColorStop(0.24, "#38343a");
    gradient.addColorStop(0.5, "#b2a080");
    gradient.addColorStop(0.76, "#302d34");
    gradient.addColorStop(1, "#111218");

    layout.nodes.slice(0, -1).forEach((left, index) => {
      const right = layout.nodes[index + 1];
      const link = couplingState.links[index];
      const segmentLength = right.x - left.x;
      const shaftStart = left.x + layout.radius * 0.45;
      const shaftEnd = right.x - layout.radius * 0.45;
      context.save();
      context.shadowColor = "rgba(0, 0, 0, 0.7)";
      context.shadowBlur = layout.radius * 0.2;
      context.fillStyle = gradient;
      context.fillRect(left.x, shaftY - halfWidth, segmentLength, halfWidth * 2);
      context.shadowBlur = 0;
      context.strokeStyle = "rgba(235, 213, 177, 0.34)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(shaftStart, shaftY - halfWidth * 0.48);
      context.lineTo(shaftEnd, shaftY - halfWidth * 0.48);
      context.stroke();

      const transferActivity = Math.min(1, Math.abs(link.torque) / 70);
      if (transferActivity > 0.002) {
        const transferDirection = Math.sign(link.torque);
        const progress = (ambientTime % 0.9) / 0.9;
        const transferX = transferDirection > 0
          ? shaftEnd - (shaftEnd - shaftStart) * progress
          : shaftStart + (shaftEnd - shaftStart) * progress;
        context.globalAlpha = 0.2 + transferActivity * 0.55;
        context.strokeStyle = transferDirection > 0 ? "#e2c48c" : "#b2c5d0";
        context.lineWidth = Math.max(1, layout.radius * 0.018);
        context.beginPath();
        context.moveTo(shaftStart, shaftY);
        context.lineTo(shaftEnd, shaftY);
        context.stroke();
        context.beginPath();
        context.arc(transferX, shaftY, Math.max(2, layout.radius * (0.035 + transferActivity * 0.025)), 0, Math.PI * 2);
        context.fillStyle = transferDirection > 0 ? "#f0d29a" : "#c5d9e2";
        context.shadowColor = context.fillStyle;
        context.shadowBlur = layout.radius * 0.12 * transferActivity;
        context.fill();
        context.shadowBlur = 0;
      }

      [left.x + layout.radius * 0.52, right.x - layout.radius * 0.52].forEach((x) => {
        drawRoundedBox(x - layout.radius * 0.11, shaftY - halfWidth * 1.65, layout.radius * 0.22, halfWidth * 3.3, layout.radius * 0.035, "#48434a", "#a69372");
        for (let bolt = -1; bolt <= 1; bolt += 1) {
          drawBolt(x, shaftY + bolt * halfWidth * 0.8, Math.max(1, layout.radius * 0.018));
        }
      });
      context.restore();
    });
  }

  function drawRoundedBox(x, y, width, height, radius, fill, stroke) {
    const corner = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + corner, y);
    context.arcTo(x + width, y, x + width, y + height, corner);
    context.arcTo(x + width, y + height, x, y + height, corner);
    context.arcTo(x, y + height, x, y, corner);
    context.arcTo(x, y, x + width, y, corner);
    context.closePath();
    context.fillStyle = fill;
    context.fill();
    context.strokeStyle = stroke;
    context.lineWidth = 1;
    context.stroke();
  }

  function drawBolt(x, y, radius) {
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = "#c0a980";
    context.fill();
    context.strokeStyle = "rgba(21, 20, 23, 0.9)";
    context.lineWidth = Math.max(0.7, radius * 0.3);
    context.stroke();
    context.beginPath();
    context.moveTo(x - radius * 0.5, y);
    context.lineTo(x + radius * 0.5, y);
    context.strokeStyle = "#403a37";
    context.lineWidth = Math.max(0.5, radius * 0.18);
    context.stroke();
  }

  function drawBearing(x, y, radius) {
    const bearingRadius = radius * 0.19;
    context.save();
    context.shadowColor = "rgba(0, 0, 0, 0.8)";
    context.shadowBlur = radius * 0.16;
    const bearing = context.createRadialGradient(x - bearingRadius * 0.35, y - bearingRadius * 0.4, 1, x, y, bearingRadius);
    bearing.addColorStop(0, "#b4a487");
    bearing.addColorStop(0.3, "#4e4948");
    bearing.addColorStop(0.72, "#25252b");
    bearing.addColorStop(1, "#0c0e13");
    context.fillStyle = bearing;
    context.beginPath();
    context.arc(x, y, bearingRadius, 0, Math.PI * 2);
    context.fill();
    context.shadowBlur = 0;
    context.strokeStyle = "rgba(215, 190, 148, 0.75)";
    context.lineWidth = Math.max(1, radius * 0.025);
    context.stroke();
    context.beginPath();
    context.arc(x, y, bearingRadius * 0.48, 0, Math.PI * 2);
    context.strokeStyle = "rgba(13, 14, 18, 0.9)";
    context.lineWidth = radius * 0.045;
    context.stroke();
    context.restore();
  }

  function drawFlywheel(node, radius, rotation) {
    const { x, y } = node;
    context.save();
    context.translate(x, y);

    // Heavy outer rim and machined edge.
    const rim = context.createRadialGradient(-radius * 0.3, -radius * 0.42, radius * 0.08, 0, 0, radius);
    rim.addColorStop(0, "#77706a");
    rim.addColorStop(0.48, "#3d3a3e");
    rim.addColorStop(0.78, "#191a20");
    rim.addColorStop(0.94, "#88806f");
    rim.addColorStop(1, "#25252b");
    context.fillStyle = rim;
    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "rgba(219, 194, 153, 0.78)";
    context.lineWidth = Math.max(1.4, radius * 0.035);
    context.stroke();

    context.beginPath();
    context.arc(0, 0, radius * 0.88, 0, Math.PI * 2);
    context.strokeStyle = "rgba(7, 8, 12, 0.9)";
    context.lineWidth = Math.max(2, radius * 0.09);
    context.stroke();
    context.beginPath();
    context.arc(0, 0, radius * 0.82, 0, Math.PI * 2);
    context.strokeStyle = "rgba(204, 175, 132, 0.38)";
    context.lineWidth = Math.max(1, radius * 0.018);
    context.stroke();

    // Evenly spaced rivets keep the wheel legible at small canvas sizes.
    const rivetCount = radius < 32 ? 8 : 12;
    for (let index = 0; index < rivetCount; index += 1) {
      const angle = (index / rivetCount) * Math.PI * 2;
      drawBolt(Math.cos(angle) * radius * 0.94, Math.sin(angle) * radius * 0.94, Math.max(1.2, radius * 0.025));
    }

    // Spoke animation is decorative and remains separate from simulated RPM.
    context.rotate(rotation);
    const spokeCount = 6;
    for (let index = 0; index < spokeCount; index += 1) {
      context.rotate((Math.PI * 2) / spokeCount);
      const spoke = context.createLinearGradient(0, -radius * 0.08, 0, -radius * 0.74);
      spoke.addColorStop(0, "#b39a72");
      spoke.addColorStop(0.22, "#625b55");
      spoke.addColorStop(1, "#28282e");
      context.fillStyle = spoke;
      context.beginPath();
      context.moveTo(-radius * 0.07, -radius * 0.14);
      context.lineTo(radius * 0.07, -radius * 0.14);
      context.lineTo(radius * 0.12, -radius * 0.75);
      context.lineTo(-radius * 0.12, -radius * 0.75);
      context.closePath();
      context.fill();
      context.strokeStyle = "rgba(231, 210, 174, 0.22)";
      context.lineWidth = Math.max(0.6, radius * 0.012);
      context.stroke();
    }
    context.rotate(-rotation);
    context.beginPath();
    context.arc(0, 0, radius * 0.66, 0, Math.PI * 2);
    context.strokeStyle = "rgba(8, 9, 13, 0.8)";
    context.lineWidth = Math.max(2, radius * 0.035);
    context.stroke();
    context.restore();

    drawBearing(x, y, radius);
    context.save();
    context.fillStyle = "rgba(3, 4, 7, 0.64)";
    context.beginPath();
    context.ellipse(x, y + radius * 1.12, radius * 0.82, radius * 0.17, 0, 0, Math.PI * 2);
    context.fill();
    drawRoundedBox(x - radius * 0.52, y + radius * 0.78, radius * 1.04, radius * 0.38, radius * 0.055, "#29272b", "#8a795e");
    context.restore();
  }

  function drawTachometer(node, radius, index) {
    const rotor = rotors[index];
    const gaugeRadius = radius * 0.78;
    const centerX = node.x;
    const centerY = node.y - radius * 1.56;
    const startAngle = Math.PI;
    const endAngle = Math.PI * 2;
    const rpmRange = rotor.redlineRpm - ROTOR_LIMITS.minimumRpm;
    const safeRpm = getRotorSafeMaximum(rotor);
    const warningProgress = (getRotorWarningThreshold(rotor) - ROTOR_LIMITS.minimumRpm) / rpmRange;
    const warningStart = startAngle + (endAngle - startAngle) * warningProgress;
    const levelConfig = getActiveLevelConfig();
    const minimumSafeRpm = Math.max(ROTOR_LIMITS.minimumRpm, levelConfig.minimumSafeRpm ?? ROTOR_LIMITS.minimumRpm);
    const minimumWarningRpm = Math.max(minimumSafeRpm, levelConfig.minimumWarningRpm ?? minimumSafeRpm);
    const minimumSafeStart = startAngle + (endAngle - startAngle) * ((minimumSafeRpm - ROTOR_LIMITS.minimumRpm) / rpmRange);
    const minimumWarningStart = startAngle + (endAngle - startAngle) * ((minimumWarningRpm - ROTOR_LIMITS.minimumRpm) / rpmRange);
    const safeProgress = (safeRpm - ROTOR_LIMITS.minimumRpm) / rpmRange;
    const safeStart = startAngle + (endAngle - startAngle) * safeProgress;

    context.save();
    context.lineCap = "round";
    context.beginPath();
    context.arc(centerX, centerY, gaugeRadius, startAngle, endAngle);
    context.strokeStyle = "rgba(8, 9, 13, 0.88)";
    context.lineWidth = Math.max(4, radius * 0.14);
    context.stroke();
    context.beginPath();
    context.arc(centerX, centerY, gaugeRadius, startAngle, minimumSafeStart);
    context.strokeStyle = "rgba(160, 91, 80, 0.92)";
    context.lineWidth = Math.max(2, radius * 0.06);
    context.stroke();
    context.beginPath();
    context.arc(centerX, centerY, gaugeRadius, minimumSafeStart, minimumWarningStart);
    context.strokeStyle = "rgba(121, 183, 207, 0.9)";
    context.lineWidth = Math.max(2, radius * 0.06);
    context.stroke();
    context.beginPath();
    context.arc(centerX, centerY, gaugeRadius, minimumWarningStart, safeStart);
    context.strokeStyle = "rgba(127, 157, 137, 0.9)";
    context.lineWidth = Math.max(2, radius * 0.06);
    context.stroke();
    context.beginPath();
    context.arc(centerX, centerY, gaugeRadius, safeStart, warningStart);
    context.strokeStyle = "rgba(197, 163, 108, 0.88)";
    context.lineWidth = Math.max(2, radius * 0.06);
    context.stroke();
    context.beginPath();
    context.arc(centerX, centerY, gaugeRadius, warningStart, endAngle);
    context.strokeStyle = "rgba(190, 128, 72, 0.9)";
    context.lineWidth = Math.max(3, radius * 0.09);
    context.stroke();
    context.beginPath();
    context.arc(centerX, centerY, gaugeRadius, endAngle - 0.035, endAngle);
    context.strokeStyle = "#e56d62";
    context.lineWidth = Math.max(3, radius * 0.1);
    context.stroke();
    context.beginPath();
    context.moveTo(centerX + Math.cos(endAngle) * (gaugeRadius - radius * 0.1), centerY + Math.sin(endAngle) * (gaugeRadius - radius * 0.1));
    context.lineTo(centerX + Math.cos(endAngle) * (gaugeRadius + radius * 0.16), centerY + Math.sin(endAngle) * (gaugeRadius + radius * 0.16));
    context.strokeStyle = "#e56d62";
    context.lineWidth = Math.max(2, radius * 0.035);
    context.stroke();

    for (let tick = 0; tick <= 10; tick += 1) {
      const progress = tick / 10;
      const angle = startAngle + (endAngle - startAngle) * progress;
      const outer = gaugeRadius + radius * 0.075;
      const inner = outer - radius * (tick % 2 === 0 ? 0.14 : 0.085);
      context.beginPath();
      context.moveTo(centerX + Math.cos(angle) * inner, centerY + Math.sin(angle) * inner);
      context.lineTo(centerX + Math.cos(angle) * outer, centerY + Math.sin(angle) * outer);
      context.strokeStyle = progress >= 1 ? "#e56d62" : progress >= warningProgress ? "#e3ad5e" : "rgba(234, 222, 202, 0.82)";
      context.lineWidth = tick % 2 === 0 ? Math.max(1.2, radius * 0.018) : Math.max(0.8, radius * 0.012);
      context.stroke();
    }

    const rpmProgress = getRpmGaugeProgress(node.rpm, rotor);
    const needleAngle = startAngle + (endAngle - startAngle) * rpmProgress;
    context.beginPath();
    context.moveTo(centerX, centerY);
    context.lineTo(centerX + Math.cos(needleAngle) * gaugeRadius * 0.77, centerY + Math.sin(needleAngle) * gaugeRadius * 0.77);
    context.strokeStyle = rotor.warningState === "REDLINE" ? "#ff8072"
      : rotor.warningState === "WARNING" ? "#f2bd69"
        : rotor.warningState === "UNDERSPEED" ? "#8fd0e6" : "#ead5ad";
    context.lineWidth = Math.max(1.3, radius * 0.025);
    context.stroke();
    context.beginPath();
    context.arc(centerX, centerY, Math.max(2, radius * 0.055), 0, Math.PI * 2);
    context.fillStyle = rotor.warningState === "REDLINE" ? "#ec7568"
      : rotor.warningState === "WARNING" ? "#e3ad5e"
        : rotor.warningState === "UNDERSPEED" ? "#79b7cf" : "#c7a86f";
    context.fill();

    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = `600 ${Math.max(6, radius * 0.105)}px Consolas, monospace`;
    context.fillStyle = "rgba(235, 224, 206, 0.84)";
    context.fillText(`TACHOMETER ${node.index}`, centerX, centerY + gaugeRadius * 0.24);
    context.font = `700 ${Math.max(5, radius * 0.078)}px Consolas, monospace`;
    const warningLabel = rotor.warningState === "UNDERSPEED" ? "LOW RPM" : rotor.warningState;
    context.fillStyle = rotor.warningState === "REDLINE" ? "#ff9184"
      : rotor.warningState === "WARNING" ? "#f2c274"
        : rotor.warningState === "UNDERSPEED" ? "#9bd6e8" : "#a9c2ae";
    context.fillText(`${warningLabel}  ${rotor.dangerPercent}% DANGER`, centerX, centerY + gaugeRadius * 0.58);
    context.font = `600 ${Math.max(5, radius * 0.073)}px Consolas, monospace`;
    context.fillStyle = "#d99a86";
    context.fillText("REDLINE", centerX + Math.cos(startAngle + (endAngle - startAngle) * 0.88) * gaugeRadius * 1.15, centerY + Math.sin(startAngle + (endAngle - startAngle) * 0.88) * gaugeRadius * 1.15);
    context.restore();
  }

  function drawRpmReadout(node, radius) {
    context.save();
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = `700 ${Math.max(8, radius * 0.17)}px Consolas, monospace`;
    context.fillStyle = "rgba(242, 226, 199, 0.96)";
    context.shadowColor = "rgba(0, 0, 0, 0.9)";
    context.shadowBlur = Math.max(2, radius * 0.08);
    context.fillText(`${Math.round(node.rpm)} RPM`, node.x, node.y + radius * 1.3);
    context.restore();
  }

  function drawMalletAndPitch(node, radius, index) {
    const rotor = rotors[index];
    const barY = node.y + radius * 1.43;
    const barWidth = radius * 1.12;
    const railWidth = radius * 0.82;
    const pitchProgress = (rotor.visualPitchHz - PITCH_SETTINGS.minimumHz) /
      (PITCH_SETTINGS.maximumHz - PITCH_SETTINGS.minimumHz);
    const malletX = node.x - railWidth / 2 + pitchProgress * railWidth;
    const malletTop = node.y - radius * 0.88;
    const malletBottom = node.y + radius * 0.52;
    const selected = index === selectedRotorIndex;

    context.save();
    context.lineCap = "round";
    context.strokeStyle = selected ? "rgba(28, 22, 14, 0.95)" : "rgba(11, 11, 15, 0.85)";
    context.lineWidth = Math.max(4, radius * 0.085);
    context.beginPath();
    context.moveTo(malletX, malletTop);
    context.lineTo(malletX + radius * 0.1, malletBottom);
    context.stroke();
    context.strokeStyle = selected ? "#e0bd80" : "#aa9068";
    context.lineWidth = Math.max(1.5, radius * 0.026);
    context.beginPath();
    context.moveTo(malletX - radius * 0.06, malletTop);
    context.lineTo(malletX + radius * 0.04, malletBottom);
    context.stroke();
    drawRoundedBox(malletX - radius * 0.19, malletTop - radius * 0.1, radius * 0.38, radius * 0.18, radius * 0.08, "#8b7054", "#d1b788");

    // A small marimba key and pitch rail are illustrative, not interactive controls.
    drawRoundedBox(node.x - barWidth / 2, barY, barWidth, radius * 0.16, radius * 0.045, "#6c4b37", "#c49c68");
    context.fillStyle = "rgba(235, 207, 164, 0.5)";
    context.fillRect(node.x - barWidth * 0.37, barY + radius * 0.035, barWidth * 0.74, Math.max(1, radius * 0.018));

    const railY = barY + radius * 0.34;
    context.strokeStyle = "rgba(177, 161, 139, 0.72)";
    context.lineWidth = Math.max(1.4, radius * 0.028);
    context.beginPath();
    context.moveTo(node.x - railWidth / 2, railY);
    context.lineTo(node.x + railWidth / 2, railY);
    context.stroke();
    for (let tick = 0; tick < 5; tick += 1) {
      const x = node.x - railWidth / 2 + (railWidth * tick) / 4;
      context.beginPath();
      context.moveTo(x, railY - radius * 0.07);
      context.lineTo(x, railY + radius * 0.07);
      context.strokeStyle = "rgba(208, 182, 143, 0.65)";
      context.lineWidth = 1;
      context.stroke();
    }
    context.beginPath();
    context.arc(malletX, railY, Math.max(2.5, radius * 0.06), 0, Math.PI * 2);
    context.fillStyle = selected ? "#f0cf91" : "#a38b68";
    context.fill();

    context.textAlign = "center";
    context.textBaseline = "bottom";
    context.font = `600 ${Math.max(5, radius * 0.07)}px Consolas, monospace`;
    const pitchLabel = ["I", "II", "III"][index] || String(index + 1);
    if (rotor.pitchFeedbackRemaining > 0) {
      context.globalAlpha = Math.min(1, rotor.pitchFeedbackRemaining / 0.2);
      context.fillStyle = rotor.pitchFeedbackDirection > 0 ? "#c5dfa5" : "#e1aa93";
      context.fillText(`PITCH ${rotor.pitchFeedbackDirection > 0 ? "RAISED" : "LOWERED"}  ${Math.round(rotor.pitchHz)} HZ`, node.x, railY - radius * 0.07);
    } else {
      context.fillStyle = selected ? "rgba(247, 222, 178, 0.96)" : "rgba(226, 212, 189, 0.72)";
      context.fillText(`PITCH ${pitchLabel}  ${Math.round(rotor.pitchHz)} HZ`, node.x, railY - radius * 0.07);
    }
    context.restore();
  }

  function drawMachine(width, height) {
    const layout = getMachineLayout(width, height);
    const showRotorReadouts = gameState !== STATES.MENU && gameState !== STATES.INSTRUCTIONS;
    drawShaft(layout);
    layout.nodes.forEach((node, index) => {
      if (showRotorReadouts) {
        drawSelectionHighlight(node, layout.radius, index);
        drawWarningHighlight(node, layout.radius, index);
        drawDampenerHighlight(node, layout.radius, index);
        drawTachometer(node, layout.radius, index);
      }
      drawFlywheel(node, layout.radius, flywheelAngles[index]);
      if (!showRotorReadouts) return;
      drawRpmReadout(node, layout.radius);
      drawMalletAndPitch(node, layout.radius, index);
      context.save();
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.font = `600 ${Math.max(6, layout.radius * 0.105)}px Consolas, monospace`;
      context.fillStyle = "rgba(235, 224, 206, 0.82)";
      context.fillText(index === selectedRotorIndex ? `${node.label}  /  SELECTED` : node.label, node.x, node.y + layout.radius * 1.94);
      context.restore();
    });
  }

  function renderScene() {
    if (sceneWidth <= 0 || sceneHeight <= 0) return;
    context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    drawBackdrop(sceneWidth, sceneHeight);
    drawAcousticTiers(sceneWidth, sceneHeight);
    drawSidePillars(sceneWidth, sceneHeight);
    drawFloorPerspective(sceneWidth, sceneHeight);
    drawStageDais(sceneWidth, sceneHeight);
    drawMachine(sceneWidth, sceneHeight);
    drawAmbientLight(sceneWidth, sceneHeight);
    drawStateTreatment(sceneWidth, sceneHeight);
  }

  function drawStateTreatment(width, height) {
    const presentation = STATE_PRESENTATION[gameState];
    context.fillStyle = presentation.wash;
    context.fillRect(0, 0, width, height);
    context.save();
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = `600 ${width < 560 ? 9 : 11}px Consolas, monospace`;
    context.fillStyle = gameState === STATES.DEFEAT ? "rgba(235, 179, 162, 0.55)" : "rgba(227, 196, 142, 0.55)";
    context.fillText(`G0750  /  ${gameState}`, width / 2, Math.max(22, height * 0.045));
    context.restore();
    if ((gameState === STATES.MENU ? selectedLevel : sessionState.level) === 2) drawLevelTwoHud(width, height);
    else drawTideHud(width, height);
  }

  function drawLevelTwoHud(width, height) {
    const panelWidth = Math.max(0, Math.min(width - 20, 430));
    if (panelWidth < 1) return;
    const isActiveRun = gameState === STATES.PLAYING || gameState === STATES.PAUSED || gameState === STATES.VICTORY || gameState === STATES.DEFEAT;
    const run = sessionState.levelTwo;
    const panelHeight = isActiveRun ? (width < 420 ? 108 : 98) : (width < 420 ? 42 : 38);
    const panelX = (width - panelWidth) / 2;
    const panelY = Math.max(42, height * 0.085);
    drawRoundedBox(panelX, panelY, panelWidth, panelHeight, 7, "rgba(11, 12, 16, 0.84)", "rgba(191, 158, 107, 0.72)");

    context.save();
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = `700 ${width < 360 ? 7 : width < 560 ? 8 : 9}px Consolas, monospace`;
    if (!isActiveRun) {
      context.fillStyle = "#e6cea5";
      context.fillText("LEVEL 2  /  THREE NODES  /  EBB-FLOOD TIDES / DAMPENERS", width / 2, panelY + 12);
      context.font = `600 ${width < 360 ? 6 : width < 560 ? 7 : 8}px Consolas, monospace`;
      context.fillStyle = "rgba(238, 227, 208, 0.9)";
      context.fillText("SELECT A NODE WITH 1, 2 OR 3  /  TUNE WITH ARROWS", width / 2, panelY + panelHeight - 11);
      context.restore();
      return;
    }
    if (run.result) {
      context.fillStyle = run.result.outcome === "VICTORY" ? "#c6dcaa" : "#e59a8e";
      context.fillText(run.result.outcome === "VICTORY" ? "LEVEL 2  /  ALL THREE NODES STABILIZED" : "LEVEL 2  /  RELAY FAILED", width / 2, panelY + 18);
      context.font = `600 ${width < 360 ? 6 : width < 560 ? 7 : 8}px Consolas, monospace`;
      context.fillStyle = "rgba(238, 227, 208, 0.9)";
      context.fillText(`FINAL SCORE  ${Math.floor(run.result.score)}`, width / 2, panelY + panelHeight - 17);
      context.restore();
      return;
    }

    const tide = sessionState.tide;
    const targetSign = tide.direction === "EBB" ? -1 : 1;
    const turning = Math.sign(tide.torque) !== 0 && Math.sign(tide.torque) !== targetSign && Math.abs(tide.torque) > 0.3;
    const directionLabel = turning ? `${tide.direction === "EBB" ? "FLOOD" : "EBB"} TO ${tide.direction} / TURNING` : tide.direction;
    const strength = Math.round(Math.min(100, Math.abs(tide.torque) / TIDE_CONFIG.torque * 100));
    const reversalTime = Math.max(0, getTidePhaseDuration(tide.direction) - tide.phaseElapsed);
    const percent = Math.floor((run.objectiveProgress / LEVEL_TWO_CONFIG.objectiveSeconds) * 100);
    const dampener = sessionState.dampener;
    const affectedLabel = dampener.affectedNodes.map((index) => String(index + 1).padStart(2, "0")).join(",");
    const dampenerLabel = dampener.phase === "IDLE" ? `NEXT DAMPENER / NODES ${affectedLabel}`
      : `DAMPENER ${dampener.phase} / NODES ${affectedLabel}`;
    context.fillStyle = tide.direction === "EBB" ? "#b9c9d6" : "#edc17c";
    context.fillText(`LEVEL 2  /  ${directionLabel}`, width / 2, panelY + (width < 420 ? 10 : 9));
    context.font = `600 ${width < 360 ? 6 : width < 560 ? 7 : 8}px Consolas, monospace`;
    context.fillStyle = "rgba(238, 227, 208, 0.9)";
    context.fillText(`CURRENT ${strength}%  /  REVERSAL IN ${reversalTime.toFixed(1)}s`, width / 2, panelY + (width < 420 ? 30 : 27));
    context.fillStyle = dampener.phase === "WARNING" ? "#efc36f"
      : dampener.phase === "ACTIVE" ? "#ec9184"
        : dampener.phase === "RECOVERY" ? "#a9c6d5" : "rgba(215, 205, 185, 0.78)";
    const dampenerY = panelY + (width < 420 ? 50 : 47);
    const dampenerCountdown = dampener.phase === "IDLE" ? "WARNING IN"
      : dampener.phase === "WARNING" ? "ACTIVE IN"
        : dampener.phase === "ACTIVE" ? "ENDS IN" : "CYCLE IN";
    const dampenerSuffix = `${dampenerCountdown} ${dampener.phaseRemaining.toFixed(1)}s`;
    context.fillText(`${dampenerLabel} / ${dampenerSuffix}`, width / 2, dampenerY);
    context.fillStyle = "#c6dcaa";
    context.fillText(`BAND ${LEVEL_TWO_CONFIG.minimumSafeRpm}-${LEVEL_TWO_ROTOR_CONFIG.safeRpm} / HOLD ${run.objectiveProgress.toFixed(1)}/${LEVEL_TWO_CONFIG.objectiveSeconds}s / ${percent}%`, width / 2, panelY + (width < 420 ? 70 : 67));
    context.fillStyle = "rgba(238, 227, 208, 0.9)";
    context.fillText(`TIME ${run.timeRemaining.toFixed(1)}s  /  SCORE ${Math.floor(run.score)}`, width / 2, panelY + panelHeight - 11);
    context.restore();
  }

  function drawTideHud(width, height) {
    const level = gameState === STATES.MENU ? selectedLevel : sessionState.level;
    const panelWidth = Math.max(0, Math.min(width - 20, 430));
    if (panelWidth < 1) return;
    const isLevelOneRun = level === 1 && gameState !== STATES.MENU && gameState !== STATES.INSTRUCTIONS;
    const panelHeight = isLevelOneRun ? (width < 420 ? 62 : 58) : width < 420 ? 42 : 38;
    const panelX = (width - panelWidth) / 2;
    const panelY = Math.max(42, height * 0.085);
    drawRoundedBox(panelX, panelY, panelWidth, panelHeight, 7, "rgba(11, 12, 16, 0.82)", "rgba(191, 158, 107, 0.62)");

    context.save();
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#e6cea5";
    context.font = `700 ${width < 360 ? 7 : width < 560 ? 8 : 9}px Consolas, monospace`;
    if (level !== 2) {
      if (gameState === STATES.MENU) {
        context.fillText("LEVEL 1 SELECTED  ·  PRESS 1 OR 2 TO CHOOSE", width / 2, panelY + panelHeight / 2);
      } else if (isLevelOneRun && sessionState.levelOne.result) {
        const result = sessionState.levelOne.result;
        context.fillStyle = result.outcome === "VICTORY" ? "#c6dcaa" : "#e59a8e";
        context.fillText(result.outcome === "VICTORY" ? "LEVEL 1 RELAY COMPLETE" : "LEVEL 1 RELAY FAILED", width / 2, panelY + 12);
        context.fillStyle = "rgba(238, 227, 208, 0.9)";
        context.font = `600 ${width < 360 ? 6 : width < 560 ? 7 : 8}px Consolas, monospace`;
        context.fillText(`FINAL SCORE  ${Math.floor(result.score)}`, width / 2, panelY + panelHeight - 12);
      } else if (isLevelOneRun) {
        const run = sessionState.levelOne;
        const progressPercent = Math.floor((run.objectiveProgress / LEVEL_ONE_CONFIG.objectiveSeconds) * 100);
        context.fillText("LEVEL 1  ·  HOLD BOTH FLYWHEELS IN SAFE RPM BANDS", width / 2, panelY + 11);
        context.font = `600 ${width < 360 ? 6 : width < 560 ? 7 : 8}px Consolas, monospace`;
        context.fillStyle = "#c6dcaa";
        context.fillText(`SAFE HOLD  ${run.objectiveProgress.toFixed(1)} / ${LEVEL_ONE_CONFIG.objectiveSeconds}s  ·  ${progressPercent}%`, width / 2, panelY + panelHeight / 2);
        context.fillStyle = "rgba(238, 227, 208, 0.9)";
        context.fillText(`TIME  ${run.timeRemaining.toFixed(1)}s  ·  SCORE  ${Math.floor(run.score)}`, width / 2, panelY + panelHeight - 11);
      } else {
        context.fillText("LEVEL 1  ·  NO TIDE CURRENT OR DAMPENERS", width / 2, panelY + panelHeight / 2);
      }
      context.restore();
      return;
    }

    const tide = sessionState.tide;
    const directionSign = tide.direction === "EBB" ? -1 : 1;
    const isTurning = Math.sign(tide.torque) !== 0 && Math.sign(tide.torque) !== directionSign && Math.abs(tide.torque) > 0.3;
    const directionLabel = isTurning
      ? `${tide.direction === "EBB" ? "FLOOD" : "EBB"} → ${tide.direction}  /  TURNING`
      : tide.direction;
    const strength = Math.round(Math.min(100, Math.abs(tide.torque) / TIDE_CONFIG.torque * 100));
    const timeRemaining = Math.max(0, getTidePhaseDuration(tide.direction) - tide.phaseElapsed);
    const statusY = width < 420 ? panelY + 12 : panelY + 11;
    context.fillStyle = tide.direction === "EBB" ? "#b9c9d6" : "#edc17c";
    context.fillText(`LEVEL 2  ·  ${directionLabel}`, width / 2, statusY);
    context.fillStyle = "rgba(238, 227, 208, 0.9)";
    context.font = `600 ${width < 360 ? 6 : width < 560 ? 7 : 8}px Consolas, monospace`;
    context.fillText(`CURRENT ${strength}%  ·  REVERSAL IN ${timeRemaining.toFixed(1)}s`, width / 2, panelY + panelHeight - 11);
    context.restore();
  }

  // Rotor physics advances only during a live session; presentation motion stays separate.
  function update(deltaTime) {
    if (deltaTime <= 0) return;
    if (gameState === STATES.PLAYING) {
      updateRotorPhysics(deltaTime);
      if (gameState === STATES.PLAYING) {
        if (sessionState.level === 2) updateLevelTwo(deltaTime);
        else updateLevelOne(deltaTime);
      }
      if (gameState === STATES.PLAYING) audioManager.updateGameplay(getActiveRotors(), couplingState.links);
    }

    if (gameState !== STATES.PAUSED) ambientTime += deltaTime;
    if (gameState !== STATES.PAUSED && !prefersReducedMotion) {
      getActiveRotors().forEach((_, index) => {
        const rate = index === 0 ? VISUAL_MOTION.leftWheelRate : index === 1 ? VISUAL_MOTION.rightWheelRate : 0.28;
        flywheelAngles[index] = (flywheelAngles[index] + rate * deltaTime) % (Math.PI * 2);
      });
    }
  }

  function frame(timestamp) {
    animationFrameId = null;
    if (!pageVisible) return;

    const delta = previousTimestamp === null
      ? 0
      : Math.min(Math.max((timestamp - previousTimestamp) / 1000, 0), MAX_FRAME_DELTA);
    previousTimestamp = timestamp;
    update(delta);
    renderScene();
    requestNextFrame();
  }

  function requestNextFrame() {
    if (animationFrameId === null && pageVisible) {
      animationFrameId = window.requestAnimationFrame(frame);
    }
  }

  function stopAnimationLoop() {
    if (animationFrameId !== null) {
      window.cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
    previousTimestamp = null;
  }

  // Lifecycle and resize observers
  const resizeObserver = typeof ResizeObserver === "function"
    ? new ResizeObserver(resizeCanvas)
    : null;

  if (resizeObserver) resizeObserver.observe(stage);
  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("keydown", (event) => {
    audioManager.userGesture();
    const key = event.key.toLowerCase();
    const code = event.code || event.key;
    const selectedIndex = key === "1" ? 0 : key === "2" ? 1 : key === "3" ? 2 : -1;
    const pitchDirection = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
    const isPitchAction = selectedIndex >= 0 || pitchDirection !== 0;

    if (gameState === STATES.MENU && (key === "1" || key === "2")) {
      event.preventDefault();
      if (!event.repeat) selectLevel(Number(key));
      return;
    }

    if (gameState === STATES.PLAYING && isPitchAction) {
      event.preventDefault();
      if (event.repeat || pressedKeys.has(code)) return;
      pressedKeys.add(code);
      if (selectedIndex >= 0) selectRotor(selectedIndex);
      else adjustRotorPitch(selectedRotorIndex, pitchDirection);
      return;
    }

    if (gameState === STATES.PLAYING && !event.repeat) pressedKeys.add(code);
    const isPauseKey = event.key === "Escape" || event.code === "Space" || key === "p";
    const isRestartKey = key === "r";
    const shouldHandle = (gameState === STATES.PLAYING || gameState === STATES.PAUSED) && isPauseKey ||
      (gameState === STATES.INSTRUCTIONS && event.key === "Escape") ||
      ((gameState === STATES.VICTORY || gameState === STATES.DEFEAT) && (isRestartKey || event.key === "Escape"));
    if (!shouldHandle) return;

    event.preventDefault();
    if (event.repeat) return;

    if (gameState === STATES.PLAYING && isPauseKey) transitionTo(STATES.PAUSED);
    else if (gameState === STATES.PAUSED && isPauseKey) transitionTo(STATES.PLAYING);
    else if (gameState === STATES.INSTRUCTIONS && event.key === "Escape") transitionTo(STATES.MENU);
    else if ((gameState === STATES.VICTORY || gameState === STATES.DEFEAT) && isRestartKey) transitionTo(STATES.PLAYING);
    else if ((gameState === STATES.VICTORY || gameState === STATES.DEFEAT) && event.key === "Escape") transitionTo(STATES.MENU);
  });
  window.addEventListener("keyup", (event) => pressedKeys.delete(event.code || event.key));
  window.addEventListener("blur", clearTransientInput);
  window.addEventListener("pointerup", () => { pointerIsDown = false; });
  window.addEventListener("pointercancel", () => { pointerIsDown = false; });
  stage.addEventListener("pointerdown", () => {
    pointerIsDown = true;
    audioManager.userGesture();
  });
  stage.addEventListener("pointerup", () => { pointerIsDown = false; });
  stage.addEventListener("pointercancel", () => { pointerIsDown = false; });
  document.addEventListener("visibilitychange", () => {
    pageVisible = document.visibilityState !== "hidden";
    previousTimestamp = null;
    if (pageVisible) requestNextFrame();
    else {
      clearTransientInput();
      audioManager.suspend();
      stopAnimationLoop();
    }
  });
  window.addEventListener("pagehide", () => {
    clearTransientInput();
    audioManager.suspend();
    stopAnimationLoop();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      pageVisible = document.visibilityState !== "hidden";
      previousTimestamp = null;
      requestNextFrame();
    }
  });

  // Initial render and guarded loop start
  updateStatePresentation();
  resizeCanvas();
  requestNextFrame();
})();
