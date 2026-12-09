# G0750 — Marimba Tachometer

## Project specification

**Genre:** 2D mechanical rhythm and speed-governance arcade game with a horror tone.

**Planned difficulty:** Level 1 introduces the coupled machinery; Level 2 adds more nodes, reversing currents, and off-beat acoustic dampeners.

> This document describes the intended game. The repository currently contains only this specification; none of the gameplay or application features below are implemented yet.

## Original game concept

Operate a marimba-like mechanical installation whose mallet pitches act as tachometer controls. The player listens and responds to the machinery to govern coupled flywheels and shaft speed, keeping every node below its redline as currents change. The horror atmosphere comes from maintaining control of this dangerous, interdependent machine under pressure; unrelated supernatural systems or combat mechanics are out of scope.

## Confirmed gameplay requirements

### Objective and core mechanic

- Govern the machine by changing mallet pitch and responding to tachometer feedback.
- Keep the flywheels and their coupled shaft speeds within safe operating limits.
- Treat each gameplay node as part of one mechanical system: changes at one node can affect the connected flywheels and shaft.
- Make speed and redline danger legible through clear visual and, where specified by the final design, audio feedback.

The precise pitch mapping, speed equations, tuning ranges, and objective thresholds remain to be defined during implementation. They must support understandable cause and effect and fair recovery from mistakes.

### Coupled flywheels and speed governance

Model flywheel speed and shaft speed as coupled values rather than independent score counters. Mallet-pitch adjustments should influence the relevant machine node, and that node should transfer or resist speed through its shaft connection. The simulation should update consistently over elapsed time so results do not depend on frame rate.

Each flywheel has a defined redline limit. Governance should provide warning before a limit is crossed and a clear consequence if the player fails to bring speed back under control. Exact warning thresholds, overspeed duration, and failure rules are planned tuning decisions, not yet specified values.

### Levels

**Level 1 — Two-node introduction**

- Introduce two connected gameplay nodes and the mallet-pitch tachometer mechanic.
- Teach how flywheel and shaft speeds respond to player adjustments.
- Establish redline warnings and safe speed governance.
- Do not include active acoustic dampeners in this level.

**Level 2 — Multi-node tide challenge**

- Use multiple connected nodes to expand the coupled speed-management challenge.
- Add reversing ebb and flood tide currents that affect the machine over time.
- Add active acoustic dampeners that operate off beat and complicate the player’s timing and pitch decisions.
- Preserve understandable feedback so the player can distinguish their adjustments from current and dampener effects.

The exact number and layout of Level 2 nodes, tide timing, dampener behavior, and difficulty values are planned implementation decisions.

### Game flow

The finished game must provide:

- A start/menu flow and entry to both levels.
- A pause state that freezes gameplay simulation and can be resumed.
- A win state when the level’s defined objective is achieved.
- A lose state when a defined failure condition is reached, including any finalized redline failure rule.
- An immediate restart that resets node speeds, shaft speeds, level effects, timers, and other run-specific state.
- Clear end-state feedback and a way to restart or return to the menu.

Exact objectives and failure thresholds should be established alongside the speed model; they are not claimed as implemented or finalized here.

## Planned controls

These are proposed controls for implementation and playtesting, not existing controls:

| Action | Planned keyboard control | Planned mouse control |
| --- | --- | --- |
| Adjust selected mallet pitch | Up / Down arrows | Click a node, then use its on-screen pitch control |
| Select a node | Left / Right arrows | Click the node or its selector |
| Pause or resume | `Space` or `Escape` | Click the Pause / Resume button |
| Restart after a run | `R` | Click the Restart button |

The final mapping may be adjusted after usability testing. Controls must be discoverable, keyboard-accessible, and avoid browser shortcuts while gameplay has focus.

## Planned technical architecture

The project will use dependency-free browser technologies:

- **HTML5 Canvas** for the game scene, machine nodes, flywheels, shafts, and in-game status indicators.
- **CSS** for the responsive page shell, menus, instructions, focus indicators, and accessible surrounding interface.
- **Vanilla JavaScript** for input, the time-based simulation, game states, drawing, and level configuration.
- **Web Audio API** may be used for synthesized mechanical and pitch feedback if it supports the final design; audio must initialize after user interaction. No external runtime libraries are planned.

### Planned application files

```text
marimba-tachometer/
├── index.html   # Accessible page shell, Canvas, menus, and status region
├── style.css    # Responsive layout, theme, and focus/reduced-motion styles
├── game.js      # Canvas engine, controls, simulation, levels, and state flow
└── README.md    # Project specification and development roadmap
```

The JavaScript should keep simulation state and update rules separate from Canvas rendering. Level-specific nodes, currents, and dampeners should be data-driven so Level 1 remains simple while Level 2 adds its effects without duplicating the engine. A single guarded animation loop should use elapsed-time updates and resize-aware high-DPI Canvas rendering.

## Responsive design, accessibility, and testing

### Responsive design

- Keep the playfield and essential machine-speed information usable on narrow and wide screens.
- Scale the Canvas for device pixel ratio while using CSS dimensions for layout and pointer coordinates.
- Keep controls and redline warnings visible without covering important machine connections.

### Accessibility

- Provide semantic HTML controls and labels outside the Canvas where appropriate.
- Support keyboard operation, visible focus, readable contrast, and status announcements for important state changes.
- Do not rely on color or sound alone to communicate speed danger, node selection, win, or loss.
- Respect reduced-motion preferences and avoid rapid flashing warnings.

### Testing requirements

- Check JavaScript syntax and whitespace/diff hygiene for each implementation phase.
- Test speed coupling, pitch response, redline warnings, overspeed behavior, and recovery at different frame rates.
- Verify Level 1 has two nodes and no active acoustic dampeners.
- Verify Level 2 has multiple nodes, reversing ebb/flood effects, and off-beat active acoustic dampeners.
- Test pause/resume, win/lose transitions, and restart resets.
- Test keyboard and mouse controls, focus changes, and responsive Canvas sizing.
- Confirm the finished project runs locally without a build step or external dependencies.

## 20-phase development roadmap

All phases below are planned. The repository currently has no game implementation.

1. **Project foundation** — Define the specification and planned file structure.
2. **Accessible page shell** — Add the semantic HTML layout, Canvas, status region, and menu controls.
3. **Responsive visual foundation** — Establish the layout, visual direction, focus states, and reduced-motion styling.
4. **Canvas engine** — Add high-DPI sizing, resize handling, drawing utilities, and a guarded animation loop.
5. **Game state flow** — Implement menu, playing, paused, win, and lose states with controlled transitions.
6. **Input foundation** — Add keyboard and mouse handling, focus cleanup, and input-to-action mapping.
7. **Machine scene** — Draw the marimba tachometer installation and its machine nodes.
8. **Two-node Level 1 layout** — Represent two nodes and their shaft connection in level data.
9. **Flywheel and shaft model** — Implement time-based coupled angular-speed simulation.
10. **Mallet-pitch control** — Connect player pitch adjustments to node behavior and tachometer feedback.
11. **Redline governance** — Add safe limits, danger warnings, recovery behavior, and finalized overspeed consequences.
12. **Level 1 objectives and feedback** — Define completion criteria and teach the introductory control loop.
13. **Level 1 validation** — Test two-node coupling, no active dampeners, redline behavior, and run completion.
14. **Multi-node simulation support** — Extend level data and simulation to support several connected nodes.
15. **Level 2 layout and selection** — Add a readable multi-node layout and node selection controls.
16. **Ebb and flood currents** — Implement reversing tide forces and clearly distinguish their effects from player input.
17. **Acoustic dampeners** — Add active off-beat dampeners and their influence on timing and speed governance.
18. **Level 2 objectives and tuning** — Set completion/failure criteria and balance multi-node, tide, and dampener pressure.
19. **Audio, accessibility, and responsive polish** — Add only needed audio feedback and refine usability across devices.
20. **Stability and release validation** — Test both levels, state transitions, input cleanup, frame-rate consistency, and dependency-free local launch.

## Running locally

Once the planned application files have been implemented, open `index.html` in a modern browser or serve the project directory with a static HTTP server, for example:

```sh
python -m http.server 8000
```

Then visit `http://localhost:8000`. No package installation or build step is planned.
