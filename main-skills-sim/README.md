# Main Skills Sim

The 47874R BATMAN simulator: a 3D model of the team's robot on the VEX V5 Override field, at full size, with physics. Drive the robot
yourself, press **Auto Skills** to watch it play a Skills route against the 60 second clock, or build a route
of your own.

It runs on your own computer, as a Windows app or in your browser, and needs no internet connection.

The robot program the route is built into is in its own repository:
https://github.com/KingBear6725/BATMAN-47874R-Skills

## The Windows app

Double-click **Main Skills Sim.exe**. It is one file and nothing has to be installed. You can copy it to another
computer or a USB stick by itself.

- **F11** fills the screen, and again goes back.
- If Windows shows a blue "Windows protected your PC" box, press **More info > Run anyway**. The app is not signed.
- Next to the `model-3d` folder the app shows the simulator in that folder. On its own it shows the version it
  was built with, and keeps your saved routes in `Documents\Main Skills Sim\routes`.
- It needs Microsoft Edge WebView2, which Windows 11 and up-to-date Windows 10 already have. The app says so if it
  is missing.

To build the app again after changing the simulator, close it and run this in the folder that holds it:

```
powershell -ExecutionPolicy Bypass -File tools\build-app.ps1
```

## In the browser, on Windows

1. On the GitHub page press **Code > Download ZIP** and unzip it (or `git clone` the repository).
2. Double-click **Start simulator.cmd**.
3. A black window opens and says `Simulator is running at http://localhost:8123/model-3d/`, and the page opens
   in your browser. Leave that window open while you use the simulator. Close it to stop.

If Windows shows a blue "Windows protected your PC" box, press **More info > Run anyway**. The file only starts
the small server in `model-3d\serve.ps1`, which serves this folder to your own computer.

No Node, Python or anything else has to be installed.

## In the browser, on a Mac, Linux or a Chromebook

Serve this folder with any local web server. With Python, in a terminal in the folder that holds
`Start simulator.cmd`:

```
python3 -m http.server 8123
```

then open `http://localhost:8123/model-3d/`. Serve this top folder, not `model-3d`. This way has not been
tested, and routes cannot be saved with it.

Opening `index.html` straight from the disk does not work.

## What it needs

- **The app, or a current browser** (Chrome, Edge or Firefox), on a computer with a graphics card or a recent laptop chip.
- **No internet connection.** Everything it uses is in the folder.

## Using it

The top bar holds the score, the 60 second clock and the two run buttons. The **side menu** down the left
edge opens everything else: press a button to open its page, and the same button, the page's ×, or Esc to
close it.

| Button | What it does |
|---|---|
| **Auto Skills** (top bar) | Resets the field and plays the route picked in the Route page, at real speed |
| **Free run** (top bar) | Resets the field and starts the 60 second clock; you drive |
| **Route** | **Watch** picks a route and lists it step by step. **Edit** changes it or builds a new one |
| **Controls** | Lift and claw sliders, the scoring presets, intake in and out, what the Loader gives |
| **View** | Cameras, and what is drawn |
| **Score** | The points, Goal by Goal and Toggle by Toggle |
| **Keys** | The keyboard keys for driving and for every preset |
| **Measurements** | The sizes the model is built to, in inches |
| **Settings** | Skills field or playing field, picture quality, lighting, background, sound |
| **Reset field** (bottom of the side menu) | Puts the field and the robot back as they were at the start |
| **Version number** (top right) | What changed in each version |

Two keys worth knowing: **M** folds the side menu down to its pictures, and **H** hides everything but the
field. The Keys page lists the rest.

Your choices are kept on your computer, so they are still there next time. The app and the browser each keep
their own.

## The routes

The Route page offers five:

| Route | What it is |
|---|---|
| Route 22 (robot code) | The route the robot program is built from. Straight lines on the tile grid, stopping to turn only over tile intersections. 88 points in 57.0 s |
| Route 21 (curves, quicker) | The same drops, driven in curves. 88 points in 54.9 s |
| Route 20 | An older route. Its back corner hits the Cups against the red wall |
| Route 17 | An older, slower route |
| Route 19 (wall checks on) | Route 17 with its distance-sensor checks switched on at each Loader visit |

All five are JSON files in the `batman.auton` format, version 2, in `robot-copy/static/`: the same format Team
Sim and the team's robot code use. The robot's copy of route 22 is the same file mirrored into the repository's
`static/` folder, and routine 5 in `src/main.cpp` loads it and runs its command steps. The older text copy,
`robot-copy/static/skills_route.txt`, is kept as the readable description of the run. Routes saved as text
files by older versions still open.

The points and times come from the model, not from the real robot.

## Building and editing routes

Open **Route** and press **Edit**. You get a working copy of the route that is lit; nothing is saved until
you press Save.

To build a route of your own, press **+ New route** at the end of the list of routes. The editor opens with a
route that has only its start, and your first click on the tiles is the first point.

- **Dots on the field** are the points the robot drives to (green forward, orange in reverse, white the
  start). Drag a dot to move it. The green line is the planned path.
- **Snap to the tile grid** is on to begin with. The white crosses are the tile intersections. A dot dropped
  within 3 in of one jumps onto it, and within 1.5 in of a tile line it jumps onto the line. Hold Alt, or
  switch Snap off, to place a dot freely.
- **Ready-made moves** add a whole action after the selected step:

  | Move | What it adds |
  |---|---|
  | Turn the Toggle ahead | Face the nearest Toggle, drive in until pressed against it, spin the flippers one full turn |
  | Back onto a Goal and let go | Turn the back to the Goal you pick, reverse onto it, let go, drive clear. The lift height is set from the Pins already on that Goal |
  | Pick up a stack with the claw | Turn the back to the stack you pick, reverse until the claw is over it, pick it up |
  | Load at the Loader | Drive to the point in front of the nearest red Loader, go in under the tube, wait for the load, back out. "Pin only" is for the first Pin on an empty Goal |

  Each move needs the robot standing in a sensible place first; if it is not, the status line says what to
  do. What a move adds are ordinary steps that you can change afterwards.
- **The list** holds every step, with a heading over each part of the route. Click a step to select it; its
  numbers appear in boxes below. Up, Down, Copy and Delete act on the selected step, and Undo takes back the
  last change.
- **Add a step**: pick the kind and press Add; it goes in after the selected step. Or switch on
  "Click the field to add points" and click on the tiles.
- **Play** drives the working copy from the start. **Play from step** runs quickly up to the selected step
  and at real speed from there.
- **Save** needs a name, and every step must be right first. The route is written as
  `robot-copy/static/NAME.auton.json` and joins the Route page. Inside the robot repository the same file is
  also copied to the repository's `static/` folder, so the simulator and the robot code share their routes.
  "Delete route" removes a route you saved (press it twice).

A saved route is JSON in the `batman.auton` format, version 2, the format Team Sim and the team's robot code
use. Each step is a `command` with its arguments, for example
`{ "type": "command", "name": "drive", "args": ["24"] }`. The built-in routes are saved in the same format, and
routes saved as text files by older versions still open.

## Skills field or playing field

**Settings > Field** switches between the Skills field (all Goals empty) and the starting layout of a normal
Match. Only the layout changes: the clock and the score are still the Skills ones, and there is one robot.

## The real robot and the simulator together

In the Windows app, the **Real robot** page links the simulator to the real robot while it drives. Plug the
VEX controller into the computer with a USB cable, turn the robot on and press **Connect to the robot**. A USB
cable straight to the brain works too. The robot program has to send its state: both robot programs do, through
`sim_link` (`include/robot/sim_link.hpp`), ten times a second. The app only listens; it never sends anything to
the robot.

While the robot runs:

- **Show the real robot**: an orange outline where the real robot's odometry says it is, and the path it drove.
- **Its controller drives here**: in Driver control the simulated robot gets the real controller's sticks and
  buttons, with the same buttons as a gamepad.
- **Start runs together**: when the robot's Autonomous starts, the route that is lit starts here; when Driver
  control starts, a Free run starts here.
- **Record each run**: each Autonomous or Driver control run is recorded, ten pairs a second, and saved when it
  ends. **Start recording** records by hand.

Recordings go to `recordings/` beside the app (or `Documents\Main Skills Sim\recordings` when the app stands
alone), one JSON file per run, named by date, time and mode. Each sample has the time, the real robot's odometry,
where the simulated robot is and where it believes it is, the sticks and the buttons. Positions are inches and
degrees in the route file's frame. The page also shows the robot's other output, such as the `[load]` lines.

The browser version has no robot link: browsers cannot read the USB port without a helper program.

### Tuning the real robot

The Skills robot code has a tuning mode. Set `TUNING_MODE` to 1 at the top of `src/main.cpp` and upload; Driver
control then runs short tests instead of the normal controls (`include/robot/tuning.hpp`). Set it back to 0 for
matches. On the controller, Left and Right pick a test, Up and Down the speed, A starts it and B stops it. The sticks
drive the robot between tests.

| Test | What it checks |
|---|---|
| Drive 24 / 48 in, Back 24 / 48 in | The drive PID: does it stop on the distance, and does it go past it |
| Turn L 90, R 90, L 180, R 45 | The turn PID, the same way |
| Square 48 in | Everything together: four sides and four left turns should end where it started |
| Push 2 tiles | Push the robot 48 in by hand: is the tracking wheel radius right |
| Spin 5 turns | Turn the robot five times by hand, lined up on a tile seam: is the inertial sensor right |
| Sit still 10 s | Drift while nothing moves |

The drive and turn tests use the same calls and limits as the route's `drive` and `turn` steps. Each result shows
under **Tuning** on the Real robot page with what the robot measured. Mark the robot's edge on the tiles with tape
before and after, measure how far it really went (a tile is 24 in) and type it under *Tiles say*. The page
suggests what to change: `linear_kP`, `linear_kD`, `angular_kP`, `angular_kD`, `tracking_wheel_radius` and `imu_scale`, all near
the top of `src/main.cpp`. Change one number at a time and run each test three times. The results and the
suggestions are saved to `recordings/DATE-tuning.json`.

## What is in the folder

| Path | |
|---|---|
| `Main Skills Sim.exe` | The Windows app |
| `Start simulator.cmd` | Starts the server and opens the page in the browser (Windows) |
| `model-3d/index.html`, `model-3d/src/` | The simulator |
| `model-3d/serve.ps1` | The small server |
| `model-3d/vendor/` | Three.js (3D graphics) and Rapier (physics), made by others, with their licences |
| `model-3d/routes/` | The older text routes, kept so routes saved by older versions still open |
| `desktop-app/`, `tools/build-app.ps1` | What the app is built from |
| `robot-copy/static/` | The routes, as `.auton.json` files, plus the readable text copy of route 22 |
| `recordings/` | Recordings of the real robot beside the simulator (made when the first is saved) |
