# Agent Guide

## Project layout

- `src/` and `include/` contain the PROS/VEX V5 robot code. Autonomous loading
  and queue execution live in `src/autonomous/` and `include/autonomous/`.
- `static/` contains routines embedded into the robot at build time.
  `src/main.cpp` selects `skills-route-22.auton.json` for routine 5 and
  `override-skills.auton.json` for routine 6. Route 22's command steps run
  through the handlers registered by `register_route_commands()`, also in
  `src/main.cpp`.
- The planner routine library saves robot-ready routines into `static/` through
  the studio server (browser `serve.py`, desktop app server) and scrubs a
  routine's file from `static/` when the library entry is deleted; the robot
  embeds whatever `static/` file its routine number selects. A saved routine is
  therefore the file the robot runs after a plain rebuild.
- `tools/auton-designer/` is the point-based planner and its desktop/MCP
  integration.
- `main-skills-sim/` is a separate command-based Skills simulator and route
  editor. It is not a duplicate of `tools/auton-designer/`: they use different
  route models and serve different workflows. Its bundled routes and the routes
  saved by its editor are `batman.auton` version 2 JSON in
  `main-skills-sim/robot-copy/static/`; saves are mirrored to the repository's
  `static/` folder when it is present. Legacy text routes are still read.

## Canonical autonomous format

New routine exports use UTF-8 JSON with `format: "batman.auton"` and
`version: 2`. The top level can include `name`, `mode` (`GAME` or `SKILLS`),
`settings`, and an ordered `steps` array.

`settings` supports:

- `route`: `BOOMERANG` or `TURN_DRIVE_TURN`
- `backwards`: whether pose moves drive in reverse
- `speed`: default motor command, 1–127

Step types:

- `pose`: centered field `x` and `y` in inches; `headingDeg` is
  counter-clockwise from +X; optional `speed` is 0–127 and otherwise falls
  back to `settings.speed`.
- `action`: a robot-registered action, with optional numeric `values`.
  `point` is the number of preceding poses: it runs before that pose, and a
  value equal to the total pose count runs after the final pose.
- `command`: a named command with primitive `args`. Commands are extensible,
  but the V5 queue only runs names with explicit robot-side handlers;
  unsupported commands invalidate the routine rather than being skipped.

Steps execute in array order. Keep producers, simulator parsers, and the robot
parser/queue consistent when changing this format. Legacy PATH.JERRYIO and
`.auton.txt` inputs remain supported; do not remove their readers as part of an
unrelated change. Main Skills command routes are simulator-specific unless
their commands have handlers in the V5 runtime.

The canonical format carries no start pose. The robot always seeds odometry from
`include/localization/field_config.hpp`, while the designer's Field page start is
a simulator-only setting kept in the browser (`field:start`). A routine that
looks right in the designer can therefore start elsewhere on the robot; check
the two placements when comparing them.

## Angle convention

Every heading the robot code stores, exports, or publishes is counter-clockwise
and normalized to `[0, 2*pi)` radians (`[0, 360)` degrees at degree
boundaries): `field_config` start headings, `localization::Pose`,
`Odometry::heading()`, IMU readings, parser output, and queue targets. Wrap with
`math::normalize_angle()` instead of hand-written `fmod` blocks, and express
constants in range (`3.0 * math::PI / 2.0`, never `-math::PI / 2.0`).

Only signed *differences* stay in `[-pi, pi)`, because they answer which way and
how far to turn; `math::angle_error()` is the API for those. Filter state may be
continuous internally, but normalize before it leaves the class.

## MCP server

The VS Code MCP server name/handle is `batman-auton-planner`, configured in
`.vscode/mcp.json`. It runs
`tools/auton-designer/desktop/mcp-server.mjs` and provides:

- Simulation: `start_auton_run`, `get_auton_run_status`, `stop_auton_run`
- Routine library: `create_auton_routine`, `list_auton_routines`,
  `get_auton_routine`, `edit_auton_routine`, `export_auton_routine`

Exports return `.auton.json` content; they do not write routine files outside
the planner's local library. Simulation/status data is local and does not
control a physical robot.

The planner library itself saves and scrubs the robot's `static/` folder:
saving a routine writes its robot-ready `.auton.json` (mode-based file name) into
`static/`, and deleting a routine removes that file from `static/`.

## Validation

- Planner format and field-setup tests:
  `node --test tools\auton-designer\route-format.test.mjs tools\auton-designer\field-setup.test.mjs`
- Install planner dependencies from `tools/auton-designer/` with `npm install`
  when needed for the desktop/MCP app.
- Build robot firmware with `pros make` in the repository root when the PROS
  CLI/toolchain is available.

Treat generated autonomous routines as untrusted until their coordinates,
headings, speeds, and registered actions have been reviewed and tested safely
on the simulator.
