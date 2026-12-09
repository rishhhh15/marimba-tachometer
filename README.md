# G0750 — Marimba Tachometer

Marimba Tachometer is a dependency-free, browser-based mechanical speed-governance game with a dark percussion-amphitheater atmosphere. Adjust the mallet pitch at each node to control its flywheel, account for torque transfer through the shared shaft, and keep the connected machine inside its safe RPM bands.

## Objective

Hold every active flywheel within its level's safe RPM band continuously for 30 seconds before the countdown expires. Rotor speed can change through pitch-driven torque, friction, shaft coupling, and—on Level 2—tide currents and acoustic dampeners. A rotor reaching its critical RPM or the timer expiring ends the run in defeat.

## Levels

| Level | Machine and safe band | Time limit | Additional systems |
| --- | --- | ---: | --- |
| **Level 1 — Introduction** | Two coupled flywheels. Node 1: 120–1200 RPM; Node 2: 120–1150 RPM. | 90 seconds | No active tide or acoustic dampeners. |
| **Level 2 — Advanced** | Three coupled flywheels. Each must stay between 400 and 1000 RPM. | 75 seconds | EBB/FLOOD current reversals every 18 seconds and warned, off-beat acoustic dampener events. |

Both levels require a 30-second continuous safe hold. If any node leaves its safe band, the hold progress resets. Safe operation earns points over time, with a completion bonus when the relay is stabilized.

## Controls

### Menu and interface

- Choose Level 1 or Level 2 with the on-screen level buttons, or press `1` / `2` in the menu.
- Use **Start Game**, **Instructions**, **Return to Menu**, **Pause**, **Resume**, **Retry Level**, and **Main Menu** buttons as shown.
- The **Sound** button toggles synthesized audio. Sound starts off.

### During a run

- Press `1` or `2` to select a flywheel; Level 2 also uses `3` for its third node.
- Press **Up Arrow** to raise the selected mallet pitch and **Down Arrow** to lower it. Each adjustment is one semitone within the 220–880 Hz pitch range. Higher pitch increases drive torque.
- Press `P`, `Space`, or `Escape` to pause or resume. The simulation, timer, tide, dampeners, and objective progress freeze while paused.

### After a run

- Press `R` or choose **Retry Level** on the victory or defeat screen to restart the selected level.
- Press `Escape` or choose **Main Menu** on a result screen to return to the menu. `Escape` also returns from Instructions to the menu.

The game uses keyboard input for in-run node selection and pitch adjustment. Mouse and touch can operate the semantic interface buttons; there are no on-screen pitch sliders.

## Audio

Audio is synthesized with the browser's Web Audio API; the project has no audio files or audio library. Select **Sound** to enable it after a user interaction. It provides quiet mechanical ambience and gameplay cues, including pitch changes, coupling, warnings, tide reversals, dampener phases, and results. Muting suspends gameplay audio. Browsers without Web Audio support can still run the game; the interface indicates that audio is unavailable.

## Features

- Two-node introductory and three-node advanced gameplay using coupled flywheel and shaft physics.
- Independent pitch control and RPM tachometers for each active node.
- Safe-band progress, countdowns, scoring, critical-RPM defeat, and result screens.
- Level 2 ebb/flood tide torque and predictable acoustic dampener warnings, active periods, and recovery phases.
- Pause, resume, restart, and return-to-menu transitions.
- Responsive HTML5 Canvas rendering with high-DPI scaling and a single guarded animation loop.
- Semantic HTML controls, visible keyboard focus, live status announcements, and reduced-motion support.
- No package installation, build step, external library, or external asset required.

## Run locally

Open `index.html` in a modern browser, or serve the project directory with Python's standard-library HTTP server. From the project root, run:

```sh
python -m http.server 8000
```

Then open <http://localhost:8000>. On Windows installations that use the Python launcher, `py -m http.server 8000` may be used instead.

## Project structure

```text
marimba-tachometer/
├── index.html   # Semantic page shell, Canvas, menus, and accessible controls
├── style.css    # Responsive visual design, focus styles, and reduced-motion rules
├── game.js      # Canvas renderer, controls, game states, physics, levels, and audio
└── README.md    # Project overview and player/run instructions
```

## Browser compatibility

Use a current desktop or mobile browser with HTML5 Canvas 2D, JavaScript, and CSS media-query support. Web Audio is optional; gameplay remains available if it is unsupported or muted. The game uses `ResizeObserver` when available and falls back to the window resize event. No specific browser-version matrix has been certified as part of this release preparation.
