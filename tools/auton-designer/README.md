# Batman 3D Autonomous Studio

> The main simulator is now [Main Skills Sim](../../main-skills-sim). This one is
> for building and playing point-based autonomous routines.

This is the project's 3D robot simulator and autonomous editor. It replaces the
old 2D routine designer. New exports use the versioned `.auton.json` format;
existing `.auton.txt` and PATH.JERRYIO files remain readable.

## Routine format

The canonical format is UTF-8 JSON with `format: "batman.auton"` and
`version: 2`. Top-level metadata includes a name, `GAME` or `SKILLS` mode, and
settings for the route controller, reverse direction, and default motor speed.
The ordered `steps` array can contain:

- `pose`: centered field x/y in inches, `headingDeg` counter-clockwise from
  +X, and a motor speed from 0 to 127.
- `action`: a registered robot action with numeric values. Its zero-based
  `point` runs before that pose; the pose count means after the last pose.
- `command`: a named command with primitive arguments, used by command-based
  routes such as Main Skills.

The robot runtime executes poses and registered actions. A command only runs
when robot code registers a handler for its name; unsupported commands make
the routine invalid rather than being silently skipped. Legacy readers remain
available for existing text assets.

## Run locally

From the repository root, start the included local server:

```powershell
.\tools\auton-designer\serve.ps1
```

Open <http://localhost:18765/tools/auton-designer/>. Press Ctrl+C in the server
terminal to stop it. If PowerShell blocks the script, run this alternative from
the repository root:

```powershell
python -m http.server 18765 --bind 127.0.0.1
```

The simulator loads Three.js and Rapier from jsDelivr, so an internet
connection is required. Opening `index.html` directly as a `file://` URL is not
supported by browsers because browsers block ES modules from local files.

## Desktop app (Windows)

The desktop app uses the same studio and robot routines as the localhost
website. It starts its own loopback-only server on an available port, so Python
is not required and the browser website remains available separately.

From `tools/auton-designer/`, install the desktop dependencies and launch the
app:

```powershell
npm install
npm run desktop
```

To create a Windows installer, run:

```powershell
npm run desktop:dist
```

The installer is written to `release/`. The desktop app, like the website,
needs an internet connection to load Three.js and Rapier from jsDelivr.

## MCP simulation tools

The VS Code MCP server is configured in `.vscode/mcp.json`. From
`tools/auton-designer/`, install dependencies with `npm install`, then start or
reload the `batman-auton-planner` MCP server in VS Code. Its first
`start_auton_run` call opens a separate desktop planner window and starts one
of the robot-compatible routines:

- `override-game`
- `override-skills`

Use the returned `runId` with `get_auton_run_status` to receive JSON snapshots
while the route runs, or `stop_auton_run` to stop it. Each snapshot reports the
robot's position and active route target in centered robot-field coordinates
(inches, heading counter-clockwise from +X), their signed x/y and distance error,
the current route step, elapsed time, and final score/notes when complete. The
simulation is local and does not connect to or control a physical robot. When
the planner window is backgrounded, status calls advance the simulation by the
time since the previous status check.

Agents can also use `create_auton_routine`, `list_auton_routines`,
`get_auton_routine`, `edit_auton_routine`, and `export_auton_routine` to manage
saved routines. Waypoints use centered field x/y coordinates in inches;
`headingDeg` is optional, counter-clockwise from +X, and omitted headings
follow the path automatically.
Edits replace the full waypoint or action list when those fields are supplied.
Action `point` indexes are zero-based, with the waypoint count meaning after
the final waypoint. Export returns the filename and exact `.auton.json` contents
as JSON; it does not write files outside the planner's saved routine library.

## Drive with a controller

Connect the VEX controller to the computer and keep the simulator tab focused.
The **Controls** page shows whether the browser detects it. The left stick
drives forward and backward; the right stick steers. R1/R2 control the intake,
L1/L2 control the lift, the D-pad selects claw presets, B scores, and Y starts
the standing-Pin pick-up action. If multiple gamepads are connected, a
VEX-named controller is preferred. The browser must expose the controller
through its Gamepad API for these controls to work.

## Find your way around

The menu is down the left side, one button per page. Its top button (or M) folds
it down to its pictures. The bar across the top holds the score, clock, run
buttons and the **Run** / **Build** switch, with the status line under it. The
odometry is at the bottom left. H hides everything over the field.

## Edit and export

1. Select **Build** and open the **Build auton** page.
2. Click the field to add waypoints; drag a waypoint to move it. **Save routine**
   stores an editable draft in this browser.
3. Set the autonomous mode, route controller, direction, and maximum motor
   command. **Download robot routine** exports a `.auton.json` file.
4. To revise an existing point-based robot routine, use **Import routine**.
   Imported registered actions are retained. Script-only routines can
   be previewed from the Route page but are not editable as field waypoints.

The export uses centered robot-field coordinates and the versioned JSON schema
read by `AutonQueue` in `src/autonomous/auton_queue.cpp`.
Recorded motion and mechanism timing are simulator-only; the robot export is a
sequence of waypoint targets and retained registered actions.

The Route page loads the same files from `static/` that are embedded into the
robot program. It can also open a downloaded `.auton.json` directly for a
simulator preview. Select the robot file in the Route page, then use **Run
route** in the top bar to start or stop it. **Routine library** opens locally
saved simulator drafts, which are separate from robot asset files. Unsupported
robot actions are reported rather than silently skipped.

## Run an exported routine on the robot

The V5 program does not load files directly from this browser. PROS embeds the
files named by `ASSET(...)` at build time:

1. Replace `static/override-game.auton.json` or
   `static/override-skills.auton.json` with the downloaded file. If you choose a
   different filename, add its matching `ASSET(...)` declaration in
   `src/main.cpp` and select that asset in the autonomous routine.
2. In `src/main.cpp`, select autonomous routine `5` (game) or `6` (skills) with
   `robot_one_routine_number`.
3. Build and upload the PROS program. The robot's `AutonQueue` parses and runs
   the embedded routine, and only calls mechanism actions registered in robot
   code.

Do not run a newly edited path on a competition robot until its coordinates,
headings, speeds, and mechanism actions have been reviewed and tested safely.
