(() => {
  "use strict";

  // DOM and Canvas setup
  const canvas = document.getElementById("game-canvas");
  const stage = document.querySelector(".scene-frame");
  const status = document.getElementById("game-status");
  const statePanels = Array.from(document.querySelectorAll(".state-panel"));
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
    INSTRUCTIONS: Object.freeze({ label: "OPERATING BRIEF", caption: "GOVERNANCE PROTOCOL", detail: "PLANNED CONTROLS", wash: "rgba(24, 38, 55, 0.18)" }),
    PLAYING: Object.freeze({ label: "SESSION ACTIVE", caption: "FOUNDATION SESSION", detail: "SIMULATION NOT ACTIVE", wash: "rgba(77, 54, 25, 0.16)" }),
    PAUSED: Object.freeze({ label: "SESSION HELD", caption: "PAUSED SESSION", detail: "STATE PRESERVED", wash: "rgba(5, 12, 22, 0.52)" }),
    VICTORY: Object.freeze({ label: "TEST PRESENTATION", caption: "VICTORY STATE", detail: "NO OBJECTIVE TRIGGER", wash: "rgba(19, 48, 36, 0.35)" }),
    DEFEAT: Object.freeze({ label: "TEST PRESENTATION", caption: "DEFEAT STATE", detail: "NO FAILURE TRIGGER", wash: "rgba(54, 17, 23, 0.4)" }),
  });
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let gameState = STATES.MENU;
  let sessionState = createFreshSessionState();
  const pressedKeys = new Set();
  let pointerIsDown = false;
  let sceneWidth = 0;
  let sceneHeight = 0;
  let devicePixelRatio = 1;
  let ambientTime = 0;
  let previousTimestamp = null;
  let animationFrameId = null;
  let pageVisible = document.visibilityState !== "hidden";

  function createFreshSessionState() {
    // Reserved for later gameplay phases; Phase 02 has no simulation variables.
    return Object.create(null);
  }

  function clearTransientInput() {
    pressedKeys.clear();
    pointerIsDown = false;
  }

  function resetSession() {
    clearTransientInput();
    sessionState = createFreshSessionState();
  }

  function updateStatePresentation() {
    const presentation = STATE_PRESENTATION[gameState];
    statePanels.forEach((panel) => {
      panel.hidden = panel.dataset.gameState !== gameState;
    });
    sceneIndexState.textContent = `/ ${gameState}`;
    sceneStateLabel.textContent = presentation.label;
    sceneCaptionTitle.textContent = presentation.caption;
    sceneCaptionDetail.textContent = presentation.detail;
    canvas.setAttribute("aria-label", `${gameState.toLowerCase()} state. ${presentation.caption}.`);

    const stateMessages = {
      MENU: "Main menu. Start a session or review the planned controls.",
      INSTRUCTIONS: "Instructions. The objective and planned controls are shown.",
      PLAYING: "Session active. Gameplay systems are not implemented yet.",
      PAUSED: "Session paused. State is preserved until resumed.",
      VICTORY: "Development test victory presentation. No gameplay objective triggered this state.",
      DEFEAT: "Development test defeat presentation. No gameplay failure triggered this state.",
    };
    status.textContent = stateMessages[gameState];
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
    const pulse = prefersReducedMotion ? 0.5 : 0.5 + Math.sin(ambientTime * 0.22) * 0.025;
    const centerX = width / 2;
    const light = context.createRadialGradient(centerX, height * 0.5, 0, centerX, height * 0.5, width * 0.24);
    light.addColorStop(0, `rgba(192, 143, 89, ${pulse * 0.08})`);
    light.addColorStop(1, "rgba(192, 143, 89, 0)");
    context.fillStyle = light;
    context.fillRect(0, 0, width, height);
  }

  function renderScene() {
    if (sceneWidth <= 0 || sceneHeight <= 0) return;
    context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    drawBackdrop(sceneWidth, sceneHeight);
    drawAcousticTiers(sceneWidth, sceneHeight);
    drawSidePillars(sceneWidth, sceneHeight);
    drawFloorPerspective(sceneWidth, sceneHeight);
    drawStageDais(sceneWidth, sceneHeight);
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
    context.fillText(`G0750  /  ${gameState}`, width / 2, Math.max(42, height * 0.13));
    context.restore();
  }

  // Animation loop: ambient scene timing only; gameplay systems are not implemented yet.
  function update(deltaTime) {
    if (gameState !== STATES.PAUSED) ambientTime += deltaTime;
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
    if (gameState === STATES.PLAYING && !event.repeat) pressedKeys.add(event.code);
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
  window.addEventListener("keyup", (event) => pressedKeys.delete(event.code));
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
