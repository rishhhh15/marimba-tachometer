(() => {
  "use strict";

  // DOM and Canvas setup
  const canvas = document.getElementById("game-canvas");
  const stage = document.querySelector(".scene-frame");
  const status = document.getElementById("game-status");
  const statePanels = Array.from(document.querySelectorAll(".state-panel"));
  const menuPanelCopy = statePanels.find((panel) => panel.dataset.gameState === "MENU")
    ?.querySelector("p:nth-of-type(2)");
  const instructionsPanel = statePanels.find((panel) => panel.dataset.gameState === "INSTRUCTIONS");
  const instructionObjective = instructionsPanel?.querySelector("p:nth-of-type(2)");
  const instructionControlKeys = instructionsPanel?.querySelectorAll(".control-list dd");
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
  const context = canvas?.getContext("2d");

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
    Object.freeze({ initialRpm: 540, driveTorque: 65, resistance: 0.07, inertia: 2.2, safeRpm: 1200, warningRpm: 1500, redlineRpm: 1800 }),
    Object.freeze({ initialRpm: 1040, driveTorque: 50, resistance: 0.08, inertia: 1.9, safeRpm: 1150, warningRpm: 1450, redlineRpm: 1800 }),
  ]);
  const COUPLING_CONFIG = Object.freeze({ stiffness: 0.01, damping: 0.12, maximumStep: 1 / 120 });
  const TIDE_CONFIG = Object.freeze({
    ebbDuration: 18,
    floodDuration: 18,
    torque: 24,
    reversalResponse: 1.1,
  });
  const LEVEL_ONE_CONFIG = Object.freeze({
    countdownSeconds: 90,
    objectiveSeconds: 30,
    safeScorePerSecond: 12,
    completionBonus: 500,
    criticalFailureRpm: 1500,
  });
  const rotors = ROTOR_CONFIG.map((config) => ({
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
  let selectedRotorIndex = 0;
  const couplingState = { relativeTwist: 0, torque: 0, speedDifference: 0 };
  let gameState = STATES.MENU;
  let selectedLevel = 1;
  let sessionState = createFreshSessionState();
  const pressedKeys = new Set();
  let pointerIsDown = false;
  let sceneWidth = 0;
  let sceneHeight = 0;
  let devicePixelRatio = 1;
  let ambientTime = 0;
  const flywheelAngles = [0, Math.PI / 8];
  let previousTimestamp = null;
  let animationFrameId = null;
  let pageVisible = document.visibilityState !== "hidden";

  function createFreshSessionState() {
    return {
      level: selectedLevel,
      tide: { direction: "EBB", phaseElapsed: 0, torque: 0 },
      levelOne: {
        timeRemaining: LEVEL_ONE_CONFIG.countdownSeconds,
        objectiveProgress: 0,
        score: 0,
        result: null,
      },
    };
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
    couplingState.relativeTwist = 0;
    couplingState.torque = 0;
    couplingState.speedDifference = 0;
  }

  function updateStatePresentation() {
    const presentation = STATE_PRESENTATION[gameState];
    if (menuPanelCopy) {
      menuPanelCopy.textContent = `Level ${selectedLevel} selected. Tune each mallet pitch to change its flywheel's drive torque and keep both speeds below their redlines${selectedLevel === 2 ? "; alternating ebb and flood currents affect both rotors" : ""}. Press 1 or 2 to choose a level.`;
    }
    if (instructionObjective) {
      instructionObjective.textContent = "Select a flywheel and change its mallet pitch. Higher pitches increase its drive torque; lower pitches reduce it.";
    }
    if (instructionControlKeys?.length >= 2) {
      instructionControlKeys[0].textContent = "↑ / ↓ arrows";
      instructionControlKeys[1].textContent = "1 / 2";
    }
    if (instructionsNote) {
      instructionsNote.textContent = "Pitch controls and shaft coupling are active. Level 2 adds alternating ebb and flood currents; acoustic dampeners are reserved for a later phase.";
    }
    if (playingPanelCopy) {
      playingPanelCopy.textContent = sessionState.level === 2
        ? "Level 2 current alternates between ebb and flood, applying smooth torque to both coupled flywheels. Adjust each mallet pitch to govern their speeds."
        : `Level 1 objective: keep both flywheels in their safe RPM bands for ${LEVEL_ONE_CONFIG.objectiveSeconds} continuous seconds before the ${LEVEL_ONE_CONFIG.countdownSeconds}-second timer expires. Tide and dampeners are inactive.`;
    }
    statePanels.forEach((panel) => {
      panel.hidden = panel.dataset.gameState !== gameState;
    });
    sceneIndexState.textContent = `/ ${gameState}`;
    const levelOneResult = sessionState.levelOne.result;
    const hasLevelOneResult = sessionState.level === 1 && levelOneResult;
    sceneStateLabel.textContent = hasLevelOneResult && gameState === STATES.VICTORY ? "RELAY COMPLETE"
      : hasLevelOneResult && gameState === STATES.DEFEAT ? "RELAY FAILED" : presentation.label;
    sceneCaptionTitle.textContent = hasLevelOneResult && gameState === STATES.VICTORY ? "LEVEL 1 VICTORY"
      : hasLevelOneResult && gameState === STATES.DEFEAT ? "LEVEL 1 DEFEAT" : presentation.caption;
    sceneCaptionDetail.textContent = hasLevelOneResult ? `FINAL SCORE ${Math.floor(levelOneResult.score)}` : presentation.detail;
    const levelDescription = gameState === STATES.MENU
      ? ` Level ${selectedLevel} selected.`
      : ` Level ${sessionState.level}${sessionState.level === 2 ? `, ${sessionState.tide.direction} current with ${Math.max(0, getTidePhaseDuration(sessionState.tide.direction) - sessionState.tide.phaseElapsed).toFixed(1)} seconds until reversal.` : ", tide current inactive."}`;
    canvas.setAttribute("aria-label", `${gameState.toLowerCase()} state. ${presentation.caption}.${levelDescription}`);

    const stateMessages = {
      MENU: `Main menu. Level ${selectedLevel} selected. Press 1 or 2 to choose, then start a session.`,
      INSTRUCTIONS: "Instructions. Select a flywheel with 1 or 2, then adjust its pitch with the Up or Down arrow keys.",
      PLAYING: sessionState.level === 2
        ? "Level 2 active. Alternating ebb and flood currents are applying smooth torque to both rotors."
        : "Level 1 active. Tide current is inactive; the shaft transfers torque between both rotors.",
      PAUSED: "Session paused. State is preserved until resumed.",
      VICTORY: hasLevelOneResult ? `Level 1 relay complete. ${levelOneResult.message} Final score: ${Math.floor(levelOneResult.score)}.`
        : "Development test victory presentation. No gameplay objective triggered this state.",
      DEFEAT: hasLevelOneResult ? `Level 1 relay failed. ${levelOneResult.message} Final score: ${Math.floor(levelOneResult.score)}.`
        : "Development test defeat presentation. No gameplay failure triggered this state.",
    };
    status.textContent = stateMessages[gameState];

    if (victoryPanelTitle && victoryPanelCopy) {
      victoryPanelTitle.textContent = hasLevelOneResult ? "Relay stabilized." : "Victory presentation.";
      victoryPanelCopy.textContent = hasLevelOneResult
        ? `${levelOneResult.message} Final score: ${Math.floor(levelOneResult.score)}.`
        : "No victory objective is active yet. This screen is reserved for controlled development and test transitions.";
    }
    if (defeatPanelTitle && defeatPanelCopy) {
      defeatPanelTitle.textContent = hasLevelOneResult ? "Relay lost." : "Defeat presentation.";
      defeatPanelCopy.textContent = hasLevelOneResult
        ? `${levelOneResult.message} Final score: ${Math.floor(levelOneResult.score)}.`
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
    if (button) button.addEventListener("click", action);
  }

  bindButton("start-game-button", () => transitionTo(STATES.PLAYING));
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

  function clampRpm(rpm) {
    if (!Number.isFinite(rpm)) return ROTOR_LIMITS.minimumRpm;
    return Math.min(ROTOR_LIMITS.redlineRpm, Math.max(ROTOR_LIMITS.minimumRpm, rpm));
  }

  function clampRotorRpm(rpm, rotor) {
    if (!Number.isFinite(rpm)) return ROTOR_LIMITS.minimumRpm;
    return Math.min(rotor.redlineRpm, Math.max(ROTOR_LIMITS.minimumRpm, rpm));
  }

  function getRotorDanger(rpm, rotor) {
    const safeRpm = Math.min(rotor.redlineRpm, Math.max(ROTOR_LIMITS.minimumRpm, rotor.safeRpm));
    const warningRpm = Math.min(rotor.redlineRpm, Math.max(safeRpm, rotor.warningRpm));
    const dangerPercent = Math.round(Math.min(100, Math.max(0,
      ((clampRotorRpm(rpm, rotor) - safeRpm) / Math.max(1, rotor.redlineRpm - safeRpm)) * 100,
    )));
    const state = rpm >= rotor.redlineRpm ? "REDLINE" : rpm >= warningRpm ? "WARNING" : "SAFE";
    return { state, dangerPercent, safeRpm, warningRpm, redlineRpm: rotor.redlineRpm };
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

    tide.phaseElapsed += deltaTime;
    while (tide.phaseElapsed >= getTidePhaseDuration(tide.direction)) {
      tide.phaseElapsed -= getTidePhaseDuration(tide.direction);
      tide.direction = tide.direction === "EBB" ? "FLOOD" : "EBB";
    }

    const targetTorque = tide.direction === "EBB" ? -TIDE_CONFIG.torque : TIDE_CONFIG.torque;
    const blend = 1 - Math.exp(-TIDE_CONFIG.reversalResponse * deltaTime);
    tide.torque += (targetTorque - tide.torque) * blend;
    return Number.isFinite(tide.torque) ? tide.torque : 0;
  }

  function evaluateCoupledDerivative(state, driveTorqueLeft, driveTorqueRight, tideTorque = 0) {
    const leftRpm = clampRpm(state[0]);
    const rightRpm = clampRpm(state[1]);
    const relativeTwist = Number.isFinite(state[2]) ? state[2] : 0;
    const couplingTorque = calculateCouplingTorque(leftRpm, rightRpm, relativeTwist);
    return [
      ((Number.isFinite(driveTorqueLeft) ? driveTorqueLeft : 0) + (Number.isFinite(tideTorque) ? tideTorque : 0) - rotors[0].resistance * leftRpm + couplingTorque) / rotors[0].inertia,
      ((Number.isFinite(driveTorqueRight) ? driveTorqueRight : 0) + (Number.isFinite(tideTorque) ? tideTorque : 0) - rotors[1].resistance * rightRpm - couplingTorque) / rotors[1].inertia,
      rightRpm - leftRpm,
    ];
  }

  function addScaledDerivative(state, derivative, scale) {
    return state.map((value, index) => value + derivative[index] * scale);
  }

  // RK4 integrates the two-rotor/shaft system together so internal torque is paired exactly.
  function integrateCoupledStep(state, deltaTime, driveTorqueLeft, driveTorqueRight, tideTorque = 0) {
    const safeState = [clampRpm(state[0]), clampRpm(state[1]), Number.isFinite(state[2]) ? state[2] : 0];
    if (!Number.isFinite(deltaTime) || deltaTime <= 0) return safeState;
    const safeDriveLeft = Number.isFinite(driveTorqueLeft) ? driveTorqueLeft : 0;
    const safeDriveRight = Number.isFinite(driveTorqueRight) ? driveTorqueRight : 0;
    const safeTideTorque = Number.isFinite(tideTorque) ? tideTorque : 0;
    const k1 = evaluateCoupledDerivative(safeState, safeDriveLeft, safeDriveRight, safeTideTorque);
    const k2 = evaluateCoupledDerivative(addScaledDerivative(safeState, k1, deltaTime / 2), safeDriveLeft, safeDriveRight, safeTideTorque);
    const k3 = evaluateCoupledDerivative(addScaledDerivative(safeState, k2, deltaTime / 2), safeDriveLeft, safeDriveRight, safeTideTorque);
    const k4 = evaluateCoupledDerivative(addScaledDerivative(safeState, k3, deltaTime), safeDriveLeft, safeDriveRight, safeTideTorque);
    const result = safeState.map((value, index) => value + (deltaTime / 6) * (k1[index] + 2 * k2[index] + 2 * k3[index] + k4[index]));
    return [clampRpm(result[0]), clampRpm(result[1]), Number.isFinite(result[2]) ? result[2] : 0];
  }

  function getRpmGaugeProgress(rpm, rotor) {
    const range = rotor.redlineRpm - ROTOR_LIMITS.minimumRpm;
    return Math.min(1, Math.max(0, (clampRotorRpm(rpm, rotor) - ROTOR_LIMITS.minimumRpm) / range));
  }

  function updateRotorWarnings(deltaTime) {
    if (gameState !== STATES.PLAYING || deltaTime <= 0) return;

    rotors.forEach((rotor) => {
      const danger = getRotorDanger(rotor.rpm, rotor);
      rotor.warningState = danger.state;
      rotor.dangerPercent = danger.dangerPercent;
      if (danger.state === "SAFE") {
        rotor.warningPulseTime = 0;
        rotor.warningPulse = 0;
        return;
      }

      rotor.warningPulseTime = (rotor.warningPulseTime + deltaTime) % (Math.PI * 2);
      const pulseStrength = danger.state === "REDLINE" ? 0.12 : 0.06;
      rotor.warningPulse = 0.78 + Math.sin(rotor.warningPulseTime * 1.8) * pulseStrength;
    });
  }

  function updateRotorPhysics(deltaTime) {
    if (!Number.isFinite(deltaTime) || deltaTime <= 0) return;
    const stepCount = Math.max(1, Math.ceil(deltaTime / COUPLING_CONFIG.maximumStep));
    const stepTime = deltaTime / stepCount;
    let criticalFailureRotorIndex = -1;

    for (let step = 0; step < stepCount; step += 1) {
      rotors.forEach((rotor) => {
        const torqueBlend = 1 - Math.exp(-PITCH_SETTINGS.torqueResponse * stepTime);
        const malletBlend = 1 - Math.exp(-PITCH_SETTINGS.malletResponse * stepTime);
        rotor.appliedPitchHz += (rotor.pitchHz - rotor.appliedPitchHz) * torqueBlend;
        rotor.visualPitchHz += (rotor.pitchHz - rotor.visualPitchHz) * malletBlend;
        rotor.pitchFeedbackRemaining = Math.max(0, rotor.pitchFeedbackRemaining - stepTime);
      });

      const state = [rotors[0].rpm, rotors[1].rpm, couplingState.relativeTwist];
      const driveTorqueLeft = rotors[0].driveTorque * (rotors[0].appliedPitchHz / PITCH_SETTINGS.defaultHz);
      const driveTorqueRight = rotors[1].driveTorque * (rotors[1].appliedPitchHz / PITCH_SETTINGS.defaultHz);
      const tideTorque = updateTideCurrent(stepTime);
      const next = integrateCoupledStep(state, stepTime, driveTorqueLeft, driveTorqueRight, tideTorque);
      rotors[0].rpm = clampRotorRpm(next[0], rotors[0]);
      rotors[1].rpm = clampRotorRpm(next[1], rotors[1]);
      couplingState.relativeTwist = Number.isFinite(next[2]) ? next[2] : 0;
      if (sessionState.level === 1) {
        criticalFailureRotorIndex = rotors.findIndex((rotor) => rotor.rpm >= LEVEL_ONE_CONFIG.criticalFailureRpm);
        if (criticalFailureRotorIndex >= 0) break;
      }
    }

    couplingState.speedDifference = rotors[1].rpm - rotors[0].rpm;
    couplingState.torque = calculateCouplingTorque(rotors[0].rpm, rotors[1].rpm, couplingState.relativeTwist);
    updateRotorWarnings(deltaTime);
    if (criticalFailureRotorIndex >= 0) {
      finishLevelOne("DEFEAT", `Flywheel ${criticalFailureRotorIndex + 1} reached the critical limit of ${LEVEL_ONE_CONFIG.criticalFailureRpm} RPM.`);
    }
  }

  function finishLevelOne(outcome, message) {
    const run = sessionState.levelOne;
    if (run.result) return;
    run.result = { outcome, message, score: run.score };
    transitionTo(outcome === "VICTORY" ? STATES.VICTORY : STATES.DEFEAT);
  }

  function updateLevelOne(deltaTime) {
    if (sessionState.level !== 1 || gameState !== STATES.PLAYING || !Number.isFinite(deltaTime) || deltaTime <= 0) return;
    const run = sessionState.levelOne;
    if (run.result) return;

    const failedRotorIndex = rotors.findIndex((rotor) => rotor.rpm >= LEVEL_ONE_CONFIG.criticalFailureRpm);
    if (failedRotorIndex >= 0) {
      finishLevelOne("DEFEAT", `Flywheel ${failedRotorIndex + 1} reached the critical limit of ${LEVEL_ONE_CONFIG.criticalFailureRpm} RPM.`);
      return;
    }

    const activeTime = Math.min(deltaTime, run.timeRemaining);
    run.timeRemaining = Math.max(0, run.timeRemaining - activeTime);
    if (run.timeRemaining <= 1e-6) run.timeRemaining = 0;
    const bothSafe = rotors.every((rotor) =>
      Number.isFinite(rotor.rpm) && rotor.rpm >= ROTOR_LIMITS.minimumRpm && rotor.rpm <= rotor.safeRpm,
    );

    if (bothSafe) {
      run.objectiveProgress = Math.min(LEVEL_ONE_CONFIG.objectiveSeconds, run.objectiveProgress + activeTime);
      run.score += LEVEL_ONE_CONFIG.safeScorePerSecond * activeTime;
    } else {
      run.objectiveProgress = 0;
    }

    if (run.objectiveProgress >= LEVEL_ONE_CONFIG.objectiveSeconds - 1e-6) {
      run.objectiveProgress = LEVEL_ONE_CONFIG.objectiveSeconds;
      run.score = Math.round(run.score + LEVEL_ONE_CONFIG.completionBonus);
      finishLevelOne("VICTORY", "Both flywheels stayed in their safe RPM bands long enough to stabilize the relay.");
    } else if (run.timeRemaining <= 0) {
      finishLevelOne("DEFEAT", "The countdown expired before the relay was stabilized.");
    }
  }

  function adjustRotorPitch(rotorIndex, direction) {
    const rotor = rotors[rotorIndex];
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
    renderScene();
    return true;
  }

  function selectRotor(rotorIndex) {
    if (gameState !== STATES.PLAYING || !rotors[rotorIndex] || selectedRotorIndex === rotorIndex) return false;
    selectedRotorIndex = rotorIndex;
    renderScene();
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

  // Responsive two-node layout backed by the live rotor physics state.
  function getMachineLayout(width, height) {
    const radius = Math.max(18, Math.min(width * 0.145, height * 0.18));
    const centerY = height * 0.59;
    return {
      radius,
      centerY,
      nodes: [
        { x: width * 0.29, y: centerY, label: "NODE 01", index: "01", ...rotors[0] },
        { x: width * 0.71, y: centerY, label: "NODE 02", index: "02", ...rotors[1] },
      ],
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
    context.save();
    context.globalAlpha = 0.2 + rotor.warningPulse * (redline ? 0.36 : 0.24);
    context.beginPath();
    context.arc(node.x, node.y, radius * (redline ? 1.15 : 1.12), 0, Math.PI * 2);
    context.strokeStyle = redline ? "#ec7568" : "#e3ad5e";
    context.lineWidth = Math.max(2, radius * (redline ? 0.055 : 0.04));
    context.shadowColor = context.strokeStyle;
    context.shadowBlur = radius * (redline ? 0.2 : 0.12);
    context.stroke();
    context.restore();
  }

  function drawShaft(layout) {
    const [left, right] = layout.nodes;
    const shaftY = layout.centerY;
    const halfWidth = Math.max(5, layout.radius * 0.105);
    const gradient = context.createLinearGradient(0, shaftY - halfWidth, 0, shaftY + halfWidth);
    gradient.addColorStop(0, "#8b7d69");
    gradient.addColorStop(0.24, "#38343a");
    gradient.addColorStop(0.5, "#b2a080");
    gradient.addColorStop(0.76, "#302d34");
    gradient.addColorStop(1, "#111218");

    context.save();
    context.shadowColor = "rgba(0, 0, 0, 0.7)";
    context.shadowBlur = layout.radius * 0.2;
    context.fillStyle = gradient;
    context.fillRect(left.x, shaftY - halfWidth, right.x - left.x, halfWidth * 2);
    context.shadowBlur = 0;
    context.strokeStyle = "rgba(235, 213, 177, 0.34)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(left.x + layout.radius * 0.45, shaftY - halfWidth * 0.48);
    context.lineTo(right.x - layout.radius * 0.45, shaftY - halfWidth * 0.48);
    context.stroke();

    const transferActivity = Math.min(1, Math.abs(couplingState.torque) / 70);
    if (transferActivity > 0.002) {
      const transferDirection = Math.sign(couplingState.torque);
      const progress = (ambientTime % 0.9) / 0.9;
      const shaftStart = left.x + layout.radius * 0.65;
      const shaftEnd = right.x - layout.radius * 0.65;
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
      context.globalAlpha = 1;
    }

    [left.x + layout.radius * 0.52, right.x - layout.radius * 0.52].forEach((x) => {
      drawRoundedBox(x - layout.radius * 0.11, shaftY - halfWidth * 1.65, layout.radius * 0.22, halfWidth * 3.3, layout.radius * 0.035, "#48434a", "#a69372");
      for (let bolt = -1; bolt <= 1; bolt += 1) {
        drawBolt(x, shaftY + bolt * halfWidth * 0.8, Math.max(1, layout.radius * 0.018));
      }
    });
    context.restore();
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
    const warningProgress = (rotor.warningRpm - ROTOR_LIMITS.minimumRpm) / rpmRange;
    const warningStart = startAngle + (endAngle - startAngle) * warningProgress;
    const safeProgress = (rotor.safeRpm - ROTOR_LIMITS.minimumRpm) / rpmRange;
    const safeStart = startAngle + (endAngle - startAngle) * safeProgress;

    context.save();
    context.lineCap = "round";
    context.beginPath();
    context.arc(centerX, centerY, gaugeRadius, startAngle, endAngle);
    context.strokeStyle = "rgba(8, 9, 13, 0.88)";
    context.lineWidth = Math.max(4, radius * 0.14);
    context.stroke();
    context.beginPath();
    context.arc(centerX, centerY, gaugeRadius, startAngle, safeStart);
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
    context.strokeStyle = rotor.warningState === "REDLINE" ? "#ff8072" : rotor.warningState === "WARNING" ? "#f2bd69" : "#ead5ad";
    context.lineWidth = Math.max(1.3, radius * 0.025);
    context.stroke();
    context.beginPath();
    context.arc(centerX, centerY, Math.max(2, radius * 0.055), 0, Math.PI * 2);
    context.fillStyle = rotor.warningState === "REDLINE" ? "#ec7568" : rotor.warningState === "WARNING" ? "#e3ad5e" : "#c7a86f";
    context.fill();

    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = `600 ${Math.max(6, radius * 0.105)}px Consolas, monospace`;
    context.fillStyle = "rgba(235, 224, 206, 0.84)";
    context.fillText(`TACHOMETER ${node.index}`, centerX, centerY + gaugeRadius * 0.24);
    context.font = `700 ${Math.max(5, radius * 0.078)}px Consolas, monospace`;
    context.fillStyle = rotor.warningState === "REDLINE" ? "#ff9184" : rotor.warningState === "WARNING" ? "#f2c274" : "#a9c2ae";
    context.fillText(`${rotor.warningState}  ${rotor.dangerPercent}% DANGER`, centerX, centerY + gaugeRadius * 0.58);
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
    context.textBaseline = "top";
    context.font = `600 ${Math.max(5, radius * 0.07)}px Consolas, monospace`;
    context.fillStyle = selected ? "rgba(247, 222, 178, 0.96)" : "rgba(226, 212, 189, 0.72)";
    context.fillText(`PITCH ${index === 0 ? "I" : "II"}  ${Math.round(rotor.pitchHz)} HZ`, node.x, railY + radius * 0.13);
    if (rotor.pitchFeedbackRemaining > 0) {
      context.globalAlpha = Math.min(1, rotor.pitchFeedbackRemaining / 0.2);
      context.textBaseline = "bottom";
      context.fillStyle = rotor.pitchFeedbackDirection > 0 ? "#c5dfa5" : "#e1aa93";
      context.fillText(rotor.pitchFeedbackDirection > 0 ? "PITCH RAISED  ↑" : "PITCH LOWERED  ↓", node.x, railY - radius * 0.12);
    }
    context.restore();
  }

  function drawMachine(width, height) {
    const layout = getMachineLayout(width, height);
    drawShaft(layout);
    layout.nodes.forEach((node, index) => {
      drawSelectionHighlight(node, layout.radius, index);
      drawWarningHighlight(node, layout.radius, index);
      drawTachometer(node, layout.radius, index);
      drawFlywheel(node, layout.radius, flywheelAngles[index]);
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
    drawTideHud(width, height);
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
      if (gameState === STATES.PLAYING) updateLevelOne(deltaTime);
    }

    if (gameState !== STATES.PAUSED) ambientTime += deltaTime;
    if (gameState !== STATES.PAUSED && !prefersReducedMotion) {
      flywheelAngles[0] = (flywheelAngles[0] + VISUAL_MOTION.leftWheelRate * deltaTime) % (Math.PI * 2);
      flywheelAngles[1] = (flywheelAngles[1] + VISUAL_MOTION.rightWheelRate * deltaTime) % (Math.PI * 2);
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
    const key = event.key.toLowerCase();
    const code = event.code || event.key;
    const selectedIndex = key === "1" ? 0 : key === "2" ? 1 : -1;
    const pitchDirection = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0;
    const isPitchAction = selectedIndex >= 0 || pitchDirection !== 0;

    if (gameState === STATES.MENU && selectedIndex >= 0) {
      event.preventDefault();
      if (!event.repeat) selectLevel(selectedIndex + 1);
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
  stage.addEventListener("pointerdown", () => { pointerIsDown = true; });
  stage.addEventListener("pointerup", () => { pointerIsDown = false; });
  stage.addEventListener("pointercancel", () => { pointerIsDown = false; });
  document.addEventListener("visibilitychange", () => {
    pageVisible = document.visibilityState !== "hidden";
    previousTimestamp = null;
    if (pageVisible) requestNextFrame();
    else {
      clearTransientInput();
      stopAnimationLoop();
    }
  });
  window.addEventListener("pagehide", () => {
    clearTransientInput();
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
