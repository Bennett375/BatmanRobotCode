// Simulator entry point: renderer, camera, field, Robot One, scoring objects, UI. Scene units: inches.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { buildField, toScene } from './field.js';
import { buildRobot } from './robot.js';
import { makePin, makeCup } from './objects.js';
import { FIELD, PIN_DIMS, CUP_DIMS, GOAL_DIMS, TOGGLE_DIMS, SKILLS_MATCH_LOADS, HEAD_TO_HEAD_MATCH_LOADS, scoringObjects } from './field-data.js';
import { ROBOT } from './robot-config.js';
import { scoreSkills } from './scoring.js';
import { loadRoute, parseRoute, routeToField, ROUTE_URL, ROUTES, loadUserRoutes } from './route.js';
import { initRouteEditor } from './route-editor.js';
import { initRobotLink } from './robot-link.js';
import { initTuning } from './tuning.js';
import { initSettings } from './settings.js';
import { initTitle } from './title.js';
import { attachTests } from './skills-tests.js';

const VERSIONS = [
  { v: 'v0.82', date: '9 Dec 2026', notes: 'Loading screen with the bat logo, 47874R BATMAN and a loading bar, so the page no longer flashes an old version number. Title screen: 47874R BATMAN much bigger in the Bebas Neue title font; the two robots stand closer together in the middle with their names under them; The Dark Knight is a black silhouette lit from behind instead of under a sheet.' },
  { v: 'v0.81', date: '9 Dec 2026', notes: 'Brighter aluminium. Motors, Brain and battery drawn like the real V5 parts: matte textured plastic; motors with cooling fins, screws and a recessed port; the Brain with its grey frame, glossy screen, numbered ports and power button; the battery with its raised end, lights and plugs. The sheet over The Dark Knight is now real cloth that falls onto the robot and settles in folds.' },
  { v: 'v0.80', date: '9 Dec 2026', notes: 'Materials: aluminium shines like clean, lightly used metal, the field frame too; plastic and rubber parts, Pins, Cups and Goals are duller. Title screen: each name sits just under its robot, the metal reflects soft studio lights, and a rim light behind each robot outlines it against the black.' },
  { v: 'v0.79', date: '9 Dec 2026', notes: 'Title screen: 47874R BATMAN over two robots on a black stage, each under a small spotlight. The Caped Crusader opens the simulator; The Dark Knight stands under a sheet draped over its shape, not released yet. Title screen in the side menu goes back to it. Hard reset, under Reset field, starts the simulator again from scratch; saved settings and routes stay.' },
  { v: 'v0.78', date: '9 Dec 2026', notes: 'Black interface: the top bar, side menu, pages and status line are black, with thin grey lines and the field faintly showing behind the pages. Labels are no longer in capitals, and 47874R BATMAN is in yellow. With H (clean view) the score stays at the top.' },
  { v: 'v0.77', date: '8 Dec 2026', notes: 'The flippers turn the right way: with the intake running inward, the paddle at a Toggle comes up from below and lifts it, as on the real robot. Two passes still turn a Toggle to red. Also fixes v0.76, which did not load.' },
  { v: 'v0.76', date: '8 Dec 2026', notes: 'Route coordinates flipped to match the field: the wall by the red Alliance Station is at x = -72, so the robot starts at x = -59.95 facing it (heading 180). Every route was turned half a turn about the field centre, so the robot drives exactly the same path. The odometry readout and the Real robot page use the new numbers.' },
  { v: 'v0.75', date: '7 Dec 2026', notes: 'Tuning the real robot: the Skills robot code has a tuning mode (TUNING_MODE in src/main.cpp) with drive, turn, square, push-by-hand, spin-by-hand and sit-still tests picked on the controller. The Real robot page lists each result, takes what the field tiles show, and suggests the drive and turn PID numbers, the tracking wheel radius and the inertial sensor scale (imu_scale, new in the robot code). Results are saved to a file.' },
  { v: 'v0.74', date: '7 Dec 2026', notes: 'The real robot and the simulator together, in the desktop app: a new Real robot page connects through a USB cable to the VEX controller. The real robot shows as an orange outline with its path, its controller drives the simulated robot in Driver control, its Autonomous starts the route here, and each run is recorded, real and simulated side by side, and saved to a file.' },
  { v: 'v0.73', date: '7 Dec 2026', notes: 'Routes saved in the route editor are JSON files (NAME.auton.json, the batman.auton format Team Sim uses), in the app and in the browser. Routes saved as text before still open. A route can only be saved when every step is right.' },
  { v: 'v0.72', date: '3 Dec 2026', notes: 'Works without an internet connection. There is a desktop app too: Main Skills Sim.exe, in its own window. F11 fills the screen in the app.' },
  { v: 'v0.71', date: '3 Dec 2026', notes: 'The simulator is called Main Skills Sim. The odometry follows the robot while you drive by hand too, not only during a route.' },
  { v: 'v0.70', date: '3 Dec 2026', notes: 'Route 22 is 1.4 s quicker: 88 points in 57.0 s, and still 88 when every load comes 0.6 s late (it was 50). The turn that goes the long way round is one turn now (turn 90 left 80) and not two; the flippers make their full turn in one move (toggle 4); the robot starts turning toward the Loader a little sooner; two stops end 2 in early. The last stop is 3 in deeper into the Midfield. A turn step can now say which way round and how fast, and a toggle step how many quarter turns.' },
  { v: 'v0.69', date: '3 Dec 2026', notes: 'Route 22 is now the robot code: the Skills routine in VS Code is built from it (229 steps). Route 21 stays in the Route menu as the quicker route with curves. Three changes to route 22. One turn now goes the long way round, so the robot is not left wound up a full circle, which cost 48 points when the inertial sensor read 1 % off. The Toggle flippers turn the other way, and the robot backs onto a Goal with a new step, onto, that reverses until the Goal stops it and so cannot stop short. 88 points in 58.4 s.' },
  { v: 'v0.68', date: '3 Dec 2026', notes: 'Trial route 22 finishes inside the clock again: 88 points in 57.5 s. Coming out of the Loader the robot no longer stops to turn on the spot; it backs out straight and rolls on to the next point, turning as it goes. It does not touch the Loader. With every load 0.3 s late it still scores 88; with every load 0.6 s late it runs out of time (80).' },
  { v: 'v0.67', date: '3 Dec 2026', notes: 'Every turn in a route now ends within 1 degree of its heading, not 2. After the turn the robot brakes, and if the inertial sensor still reads more than 1 degree off it turns slowly toward the heading until it reads inside. The robot code does the same. Route 21: 88 points in 54.9 s (1.5 s more), all 10 error tests keep 88, every turn within 0.96 degrees. Routes 20, 17 and 19 still score 88. Trial route 22 had 1.2 s spare and now runs out of time: 80 points.' },
  { v: 'v0.66', date: '3 Dec 2026', notes: 'A side menu down the left edge opens the pages: Route, Controls, View, Score, Keys, Measurements, Settings, with Reset field at the bottom. Its top button, or the M key, folds it down to its pictures. Each page has an x to close it. The top bar now holds only the score, the clock and the run buttons, with a line along its edge that fills as the 60 seconds go by. The picture is centred on the part of the window the menu leaves free.' },
  { v: 'v0.65', date: '3 Dec 2026', notes: 'Building routes is easier. The Route menu has a "+ New route" button: it opens the editor with a route of your own, ready for your first click on the field. Ready-made moves add a whole action in one press: turn the Toggle, back onto a Goal and let go (it counts the Pins and sets the lift height), pick up a stack, load at the Loader. Dots jump onto the tile intersections, shown as white crosses, and onto the tile lines. The step list has headings for each part of a route.' },
  { v: 'v0.64', date: '3 Dec 2026', notes: 'New trial route 22, in the Route menu: route 21 driven in straight lines. The robot turns only over tile intersections and drives straight from one to the next, along the tile lines or diagonally, and it stays out of the lane beside the first Goal. 88 points in 58.8 s, so only 1.2 s are spare; with every load 0.3 s late it scores 80. Route 21 is still the robot code.' },
  { v: 'v0.63', date: '2 Dec 2026', notes: 'Route 21 is now the robot code: the Skills routine in VS Code is built from it (240 steps). It passes the Cups against the red wall without touching them. Route 20 stays in the Route menu as the robot code until 2 Dec.' },
  { v: 'v0.62', date: '2 Dec 2026', notes: 'Found what made about one Skills run in ten lose points. Two things. In the simulator, the shape of an Alliance Goal had a thin plate at the bottom that now and then threw the robot as it seated on the Goal: fixed. In the route, the robot drives its back corner into the Cups that stand against the red wall beside the first Goal, and a knocked-over Cup sometimes ends up in the intake at the Loader. New trial route 21 goes into that lane straighter and passes the Cups without touching them. Route 20 is still the robot code.' },
  { v: 'v0.61', date: '1 Dec 2026', notes: 'The Route menu has two modes. Watch plays a route. Edit changes one or builds a new one: drag its points on the field, change each step in boxes, play from any step, and save it as a new route in the menu. Settings has a Field switch: Skills field or playing field (match layout). Fixed: a route now scores the same however fast the picture is drawn.' },
  { v: 'v0.60', date: '30 Nov 2026', notes: 'Route 20 is now the robot code: the Skills routine in VS Code is built from it (240 steps). Route 17 stays in the Route menu as the old robot code.' },
  { v: 'v0.59', date: '29 Nov 2026', notes: 'Route 20 settled after more than 100 test runs: it keeps the three time-savers that proved reliable and drops three that lost a Pin about one run in four. 88 points in 53.6 s, and still 88 when every load comes a second late. A sixth load for 98 points fits on a clean run but not reliably, so it is left out. New route steps deadline and resume skip a stretch of the route when the run is behind time.' },
  { v: 'v0.58', date: '29 Nov 2026', notes: 'Route 20, in the Route menu: route 17 made quicker. Fewer stops to turn, the lift rises while the robot drives, and the lane to the second stack is one sweep. 88 points in 52.3 s, 4.5 s faster than route 17, and it still scores 88 when every load comes a full second late.' },
  { v: 'v0.57', date: '29 Nov 2026', notes: 'At the Loader the robot now waits until the load is inside the intake instead of a fixed 2.3 s, and on the second-Goal visits the claw lifts a little later so the load has time to arrive. 88 points in 56.8 s, and all 10 error tests keep 88 for the first time, including loads that come 0.6 s late.' },
  { v: 'v0.56', date: '29 Nov 2026', notes: 'Route 17 uses its odometry more: twenty moves that drove a set distance from wherever the robot was now drive to a point on the field, so each move corrects the one before. 88 points in 57.9 s, and 9 of 10 error tests keep all 88 (it was 7).' },
  { v: 'v0.55', date: '29 Nov 2026', notes: 'Odometry on screen: a light blue outline on the tiles shows where the robot believes it is, and a line at the bottom left gives its believed position, how far off that is, and how much sideways movement went unseen. View menu, Odometry, switches it off. The tracking wheel is drawn between the drive pods.' },
  { v: 'v0.54', date: '26 Nov 2026', notes: 'Route 17 aims each push onto a Goal at the Goal itself and finishes straight. A push that sometimes jammed and put a stack on 1.7 in off no longer does; every drop is within 0.18 in and the run is 57.9 s. Still 7 of 10 error tests: the ones that fail now all lose a load at the Loader.' },
  { v: 'v0.53', date: '26 Nov 2026', notes: 'The odometry now works like the robot\'s: one tracking wheel and the inertial sensor, so sideways movement is not seen. Two new error tests make the robot crab 2 % as it drives. Route 17 keeps 88 in 7 of 10 tests under this harder model; route 19, with wall checks on, in 8.' },
  { v: 'v0.52', date: '26 Nov 2026', notes: 'Four distance sensors, one on each side of the robot, and a new route step, wall, that reads one of them and corrects where the robot believes it is from the wall it faces. Route 17 uses it twice at each Loader visit. Where the sensors sit is assumed until measured.' },
  { v: 'v0.51', date: '25 Nov 2026', notes: 'The lift scale now comes from measurements of the robot: a 3/4 in winch on two 200 rpm motors, 1.8 s from bottom to top, 46 in at the top. That puts the top at 2147 motor degrees, and the routes are rescaled to match. Route 17: 88 points in 58.5 s.' },
  { v: 'v0.50', date: '25 Nov 2026', notes: 'The lift is rescaled after it went far too high on the real robot: its top is 46 in (measured) and is reached at about 2400 motor degrees, not 5000, with two 200 rpm motors. Every lift position in the routes is about half what it was. Route 17: 88 points in 58.8 s.' },
  { v: 'v0.49', date: '25 Nov 2026', notes: 'Driving into a Toggle no longer turns it; only the spinning flippers do. All three routes now press against each Toggle, which squares the robot, and then spin four quarter-turns. Route 17: 88 points in 58.9 s, and a robot set down turned 4 degrees still scores 88.' },
  { v: 'v0.48', date: '25 Nov 2026', notes: 'Route 17 turns both Toggles by spinning the flippers: four quarter-turns at each, standing just short of it, with no ramming. 88 points in 57.5 s. Routes 16 and 18 still ram.' },
  { v: 'v0.47', date: '25 Nov 2026', notes: 'The new flippers: a spinning bar with two grey paddles outside each flipper arm, chained to the intake, so they turn whenever the intake runs. A paddle sweeping past a Toggle turns it one face; X spins them half a turn. The blue number plates and the old round bumpers are gone.' },
  { v: 'v0.46', date: '25 Nov 2026', notes: 'Two measurements from the robot: the drivetrain is 15 in long (the model already had that) and the lowered lift is 17.9 in tall (the model had 17.56; fixed). Route 17 is now the route in the robot code; route 16 moved to the Route menu as an older option.' },
  { v: 'v0.45', date: '25 Nov 2026', notes: 'From the new photos: the clear sheet between the flipper arms is gone, and the two blue 47874R number plates are on the lift tower. The grey flipper plates and the ramp are waiting for measurements.' },
  { v: 'v0.44', date: '24 Nov 2026', notes: 'The Route menu now lets you pick which Skills route to play: 18 (tuned for time, 88 points in 56.2 s), 17 (no spin) or 16 (the one in the robot code). Auto Skills plays the one that is lit.' },
  { v: 'v0.43', date: '24 Nov 2026', notes: 'Skills route 17: no spin on the way to the second standing stack (the robot reverses down the lane beside the first Goal), harder Toggle rams that straighten a 4-degree turned start, and a deeper ram at the second Toggle. 88 points in 57.4 s; 19 of 22 error tests keep all 88.' },
  { v: 'v0.42', date: '24 Nov 2026', notes: 'Skills route 16: one turn reversed so the robot no longer winds up a full circle before the Loader, which made small inertial-sensor errors large. 88 points in 56.5 s; 18 of 22 error tests keep all 88 (13 before).' },
  { v: 'v0.41', date: '24 Nov 2026', notes: 'Added a collision check (sim.tests.collisions()): the robot ploughs through loose Pins and Cups, walls and Goals while every object is watched. Nothing was launched, sank or left the field.' },
  { v: 'v0.40', date: '24 Nov 2026', notes: 'Fixed: the physics could throw the robot a foot away from a Goal it was pressed against. A step may no longer speed the robot up by more than 12 in/s; ordinary runs never reach that.' },
  { v: 'v0.39', date: '23 Nov 2026', notes: 'A match load now falls out of the Loader onto the red ramp, slides down it and drops in behind the front roller. Skills route 15: the robot arrives on the Loader centre line, and every move has a time limit. 88 points in 55.9 s; 13 of 22 error tests keep all 88.' },
  { v: 'v0.38', date: '23 Nov 2026', notes: 'Skills route 14: the robot corrects which way it faces after ramming each Toggle, every drive-to-a-point gives up after 3 s, and the Loader wait is 2.3 s. 88 points in 56.4 s; 11 of 22 error tests keep all 88.' },
  { v: 'v0.37', date: '23 Nov 2026', notes: 'Skills route 13: moves that end against a Goal, wall or Toggle give up after about a second, and the robot corrects its position each time it backs onto a Goal. 88 points in 55.0 s; 8 of 22 error tests now keep all 88 (5 before). The test batch is built in: sim.tests.run().' },
  { v: 'v0.36', date: '23 Nov 2026', notes: 'The red ramp is straight when left alone and bends from its bottom only while it is pushed against a wall, a Loader or a Goal. Added test settings that replay the Skills run with real-robot errors; the results are in SKILLS_REPORT.md.' },
  { v: 'v0.35', date: '23 Nov 2026', notes: 'The red ramp is one flat plate that bends from its bottom edge. The clear sheet on top is flat again. The black flipper bumpers sit at the height of the Toggle edge between colours, and the robot starts with them just short of it.' },
  { v: 'v0.34', date: '23 Nov 2026', notes: 'The ramp the match loads go down is the red plate on the intake arm. It now reaches the wall: at the start its tip bends up against the inside face of the wall while the flippers stay just clear of the Toggle.' },
  { v: 'v0.33', date: '23 Nov 2026', notes: 'Goals now have the dip a Pin drops into (a funnel in the Goal colour down to a small hole) instead of a black hole, in the picture and in the physics. The clear sheet between the flipper arms curls up at the front. The robot starts a quarter inch further from the Toggle so the flippers are just out of touch.' },
  { v: 'v0.32', date: '23 Nov 2026', notes: 'Skills run now scores 88 points in 54.1 s. The first red Goal stops at five Pins; the second red Goal gets three Pins from the Loader, the audience-side Toggle is rammed to red so they count, and the run ends in the Midfield.' },
  { v: 'v0.31', date: '23 Nov 2026', notes: 'Skills run now scores 78 points in 48.3 s. The lift and claw move while the robot drives, the Loader is entered on one curve, the second tape-line stack is picked up on the way to the Loader, and the red Goal takes six Pins. The lift is faster, down more than up.' },
  { v: 'v0.30', date: '23 Nov 2026', notes: 'The clear plate on the claw is re-measured from the rear photo: 6.4 x 4.1 in with a round 2.8 in hole that opens to the top, where the model had a narrower slot. The driver controls are locked while Auto Skills runs, so a stray key cannot spoil the run.' },
  { v: 'v0.29', date: '23 Nov 2026', notes: 'Skills run now scores 68 points in 57.3 s. A sixth Pin, loaded with no Cup, starts a second Goal (the neutral Goal). The two tape-line stacks are picked up with the claw at the back, the way the Pick up stack button does it. Loading only starts counting once the robot is under the Loader.' },
  { v: 'v0.28', date: '23 Nov 2026', notes: 'New Skills run, written again from the start. After the Toggle and the Preload it takes the two yellow Pin-and-Cup stacks from the tape lines beside the red Goal, then two match loads: 58 points in 44.7 s (the old run needed 52.1 s). One Goal holds five Pins at most, so more points needs a second Goal; that is the next step.' },
  { v: 'v0.27', date: '23 Nov 2026', notes: 'Smoother picture: more pixels are drawn than the screen shows and averaged down, so small parts no longer look blocky from far away. New Settings menu: picture quality, four kinds of lighting with a brightness slider, five backgrounds (dark studio, stadium, tiles, gym hall, open sky), and sound for the robot and for the score going up or down.' },
  { v: 'v0.26', date: '23 Nov 2026', notes: 'Auto Skills on screen now runs exactly as it was tuned. The page used to step the simulation once per frame, and at that step size two match loads were dragged off the stack (38 points). It now always steps the same way: 58 points in 52.1 s.' },
  { v: 'v0.25', date: '23 Nov 2026', notes: 'New page layout. Everything is on a top bar: menus for Controls, View, Score, Keys, Route and Measurements on the left, the score, timer, Free run and Auto Skills in the middle, the version on the right. Each menu opens one page (Esc or the same menu closes it), the field fills the window, and the status line sits in a strip under the bar.' },
  { v: 'v0.24', date: '23 Nov 2026', notes: 'The robot starts facing the Toggle, with the flipper bumpers just short of it. The Skills route rams it at once, backs off and rams again: the Toggle is red one second into the run, and the route scores 58 points in 52.1 s.' },
  { v: 'v0.23', date: '23 Nov 2026', notes: 'Match loading takes 2 seconds: the Skills route now scores 58 points in 53.6 s. The same route is written out as C++ in robot-copy (routine 6), in the style of the team\'s own routines. A stopped robot now holds its exact position instead of creeping.' },
  { v: 'v0.22', date: '23 Nov 2026', notes: 'Goal aligner at the bottom of the robot: backed onto a Goal it stops with the Goal exactly under the claw. Route runs report how far off-centre each drop is. Match loading takes 2.5 s. The Skills route now rams the Toggle twice with the flipper arms and makes every drop on the aligner: 58 points in 55.6 s, each drop within 0.06 in of the Goal\'s axis.' },
  { v: 'v0.21', date: '23 Nov 2026', notes: 'Goals collide at their real size. The collision shape was up to 0.4 in too small at the corners; it now follows the outline in the game manual (5.61 in across flats, corners cut 3.22 in from the centre).' },
  { v: 'v0.20', date: '23 Nov 2026', notes: 'Loaders and Toggles are solid; the robot used to drive straight through them. The Loader goes up as the robot comes in to load and stays up until it backs away. The clear sheet between the flipper arms now has the notch seen in the photos, so a raised Loader fits between the arms and the intake ends up under it. The route file approaches the Loader straight on: still 58 points, now in 58.5 s.' },
  { v: 'v0.19', date: '23 Nov 2026', notes: 'Tall stacks stand straight. A stack nine objects high used to lean about 1.3 degrees (0.6 in at the top); now every level is within about a tenth of a degree of upright. Driving off without lifting clear still pulls the top Pin off.' },
  { v: 'v0.18', date: '23 Nov 2026', notes: 'Scored Pins and Cups hold still. A stack used to keep rocking for good (the top of a 9-high stack swayed about 0.08 in); now each level is at rest about a second after it is let go, and stays there until something moving touches it. Stacks can still be knocked over.' },
  { v: 'v0.17', date: '23 Nov 2026', notes: 'Every part of the robot is now solid: brain, battery, motors, intake arm, lift stages, carriage and claw arms each have their own collision shape, and the lift carries them up with it. The lift and claw stop when any of them meets a Goal or a wall. "Collision shapes" in the View panel draws what the physics collides with.' },
  { v: 'v0.16', date: '23 Nov 2026', notes: '"Watch Skills route" button beside the clock plays the route at real speed and draws the robot\'s path on the tiles. Match loading takes 3 seconds, the time a person needs; the route waits for it and still scores 58, now in 54.2 s.' },
  { v: 'v0.15', date: '23 Nov 2026', notes: 'Starts in Red 1 under the Toggle. Route file version 4 is a route written from scratch: Toggle to red, Preload and four match loads stacked on the red Alliance Goal, finish in the Midfield. 58 points in 49.4 s here. Route steps can take a speed.' },
  { v: 'v0.14', date: '23 Nov 2026', notes: 'Route moves now end on LemLib\'s exit settings. Route file version 3: your toggle routine and Preload score with the Red 1 headings and three distances tuned here. It scores 10 points in 9.7 s in the simulator.' },
  { v: 'v0.13', date: '23 Nov 2026', notes: 'Runs the Skills route file: "Run the route" in the Skills route file panel resets the field, drives every step with the clock running and reports the time and score. Version 1 of the route (the reference routine as written) scores 0 here.' },
  { v: 'v0.12', date: '23 Nov 2026', notes: 'Reads the Skills route from robot-copy/static/skills_route.txt, the same file the robot program is built from, and lists it in a new panel. It does not drive the route yet.' },
  { v: 'v0.11', date: '23 Nov 2026', notes: 'Score switches the rollers to outtake and leaves them there until the next pose (1 or 2), so a latched intake cannot pull the object back. Keys no longer go dead after dragging a slider. Match loading as the team does it: the Loader goes up and the Pin and Cup drop into the inside of the intake, behind the front roller.' },
  { v: 'v0.10', date: '23 Nov 2026', notes: 'Tipping: with the lift up the robot can lift its wheels when it launches, stops or turns hard, and can go over. The weights behind it are assumed. "Tipping" in the View panel switches it off.' },
  { v: 'v0.9', date: '23 Nov 2026', notes: 'What the claw holds is now solid: it pushes loose objects and is stopped by Goals and walls, and so is the claw itself. The lift and claw stop instead of passing through a Goal. Lift strings run along the uprights.' },
  { v: 'v0.8', date: '23 Nov 2026', notes: 'Claw 1.4 in lower. Stack pick-up in two presses of 2: claw to its highest angle, then down to 90, and the Pin comes up with its Cup. The claw now collides with loose Pins and Cups, so leaving a stack without Score pulls it over. Nested Pins and Cups centre on each other: stacks six Pins high stand. Pins have their six-sided flange and no longer roll. Match Loads wait beside the red wall.' },
  { v: 'v0.7', date: '23 Nov 2026', notes: 'A Cup can go in first: the intake draws Cups in instead of shoving them, and Cup-then-Pin makes a unit that goes straight into a Goal. Score key (Space) lets go and lifts clear, like the B button in the team code. Rollers run both ways: E in, Q back out of the front. Match loading works with a Pin already held, with a choice of Pin, Cup or both. Scoring height is worked out from the real stack.' },
  { v: 'v0.6', date: '22 Nov 2026', notes: 'Skills start is now legal: side-on against the red wall with the red/yellow Preload in the claw. Midfield uses the inner tape edge. RULES_CHECK.md lists every Skills rule and how it is handled.' },
  { v: 'v0.5', date: '22 Nov 2026', notes: 'Works like the Override robots in RESEARCH.md: flipper arms push Toggles on contact, a standing Cup with its Pin is taken in as one unit, match loading at the red Loaders, units stack on a Placed Pin.' },
  { v: 'v0.4', date: '22 Nov 2026', notes: 'Live Skills score and 60 s timer. Scoring presets. Claw picks up standing Pins. Driver stick curve from the team code, with gamepad support. New panels that minimise.' },
  { v: 'v0.3', date: '22 Nov 2026', notes: 'Robot re-measured from photo crops. Working intake. Cascade lift strings. Motors, brain and battery reshaped, no overlaps.' },
  { v: 'v0.2', date: '22 Nov 2026', notes: 'Open rear between the drive pods, soft shading, cables, wall details.' },
  { v: 'v0.1', date: '22 Nov 2026', notes: 'First Robot One model, 1:1 Override field, physics, keyboard driving.' },
];

const $ = (id) => document.getElementById(id);
const statusEl = $('status');
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x12161c);
scene.fog = new THREE.Fog(0x12161c, 420, 1100);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(38, 1, 1, 3000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 8; controls.maxDistance = 700;

// lights: a soft key with shadows plus two fills, like a gym with overhead fixtures
const key = new THREE.DirectionalLight(0xfff4e2, 1.9);
key.position.set(-90, 190, 120); key.castShadow = true;
key.shadow.mapSize.set(4096, 4096);
const sc = key.shadow.camera; sc.left = -110; sc.right = 110; sc.top = 110; sc.bottom = -110; sc.near = 20; sc.far = 520;
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.25; key.shadow.radius = 3;
scene.add(key);
const fill = new THREE.DirectionalLight(0xcfe0ff, 0.7); fill.position.set(120, 90, -80); scene.add(fill);
const hemi = new THREE.HemisphereLight(0xdfe8f5, 0x3a3f47, 0.4); scene.add(hemi);

// ---------- field ----------
const field = buildField();
scene.add(field.group);
const toggleStart = Object.fromEntries(Object.entries(field.toggles).map(([id, tg]) => [id, tg.userData.state]));

// ---------- scoring objects (visual placement; physics takes over when it loads) ----------
const objects = [];   // { mesh, kind, colors/up, home: {position, quaternion} }
const objectRoot = new THREE.Group(); scene.add(objectRoot);
function addObject(mesh, kind, extra, pos, quat) {
  mesh.position.copy(pos); if (quat) mesh.quaternion.copy(quat);
  objectRoot.add(mesh);
  const o = { mesh, kind, ...extra, home: { position: pos.clone(), quaternion: mesh.quaternion.clone() } };
  objects.push(o); return o;
}
function layoutObjects(mode = 'skills') {
  objects.length = 0; objectRoot.clear();
  const seat = CUP_DIMS.height - PIN_DIMS.halfHeight; // height of a Pin's bottom tip when it sits in a Cup on the floor
  for (const d of scoringObjects(mode)) {
    if (d.kind === 'cup') {
      addObject(makeCup(d.up), 'cup', { up: d.up }, toScene(d.x, d.y, 0));
      if (d.pin) addObject(makePin(d.pin), 'pin', { colors: d.pin }, toScene(d.x, d.y, seat));
    } else if (d.kind === 'pin-flat') {
      // lying on the floor, yellow (bottom) half toward the Cup; inner tip just outside the Cup's 1.58 in base
      const rf = PIN_DIMS.flangeAcrossFlats / 2, rt = PIN_DIMS.tipDiameter / 2, hh = PIN_DIMS.height / 2;
      const tilt = Math.asin((rf - rt) / hh);                    // rests on a flat of the flange and the inner tip
      const inner = CUP_DIMS.rimDiameter / 2 + 0.12;
      const dir = new THREE.Vector3(d.dir[0], 0, -d.dir[1]);
      const axis = dir.clone().multiplyScalar(Math.cos(tilt)).add(new THREE.Vector3(0, Math.sin(tilt), 0)); // bottom tip -> top tip
      const base = toScene(d.x, d.y, rt * Math.cos(tilt)).addScaledVector(dir, inner + rt * Math.sin(tilt));
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
      // roll it about its own axis until one of the six flange flats (normals at 30, 90, 150... degrees) faces the tiles
      let roll = 0, lowest = Infinity;
      for (let deg = 0; deg < 60; deg++) {
        const y = new THREE.Vector3(Math.cos(Math.PI / 6), 0, Math.sin(Math.PI / 6)).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg)).applyQuaternion(q).y;
        if (y < lowest) { lowest = y; roll = deg; }
      }
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(roll)));
      addObject(makePin(d.colors), 'pin', { colors: d.colors }, base, q);
    } else if (d.kind === 'pin-in-goal') {
      const g = field.goals[d.goal];
      addObject(makePin(d.colors), 'pin', { colors: d.colors }, g.position.clone().setY(g.userData.height - PIN_DIMS.halfHeight));
    }
  }
}
// Which field a reset sets up; it is the Skills field every time the page opens. 'skills' is the Skills field (RSC4: Goals empty, Skills Match Loads);
// 'head-to-head' is the playing field of a normal Match: each of the five neutral Goals starts with a yellow/yellow
// Pin, and the red Alliance's Match Loads wait beside the wall. It always starts as Skills and is not remembered.
// Only the starting layout changes: the clock and the score are still the Skills ones.
let fieldMode = 'skills';
const matchLoads = () => (fieldMode === 'skills' ? SKILLS_MATCH_LOADS : HEAD_TO_HEAD_MATCH_LOADS);
layoutObjects(fieldMode);

// ---------- robot ----------
const robot = buildRobot(); const title = initTitle({ renderer, scene, $ });
scene.add(robot.group);
// Skills start (SG1, RSC2 a): inside 18 in, touching the tiles and the Field Perimeter in the Quadrant next to the red
// Alliance Station (Red 1 in Figure Q-1), not touching the Toggle, the Loaders, the Load Zones or any Goal.
// The Toggle sits on top of that wall between y 57.2 and 83.2, about 12 in up, so the robot can stand beneath it.
// The robot starts facing the Toggle (as Robot Two's `diddler_toggle` routine does).
// So: in Red 1, square to the red station's wall, nose toward the Toggle, with the flipper bumpers right at the
// Toggle's edge between colours and just out of touch of it: nothing may touch the Toggle at the start.
// "In touch" is the simulator's own test,
// bumperAtToggle() depth < TOUCH, which a centre 10.15 in from the wall would just meet; 10.25 leaves 0.10 in.
// In this pose the top end of the ramp (the red plate on the intake arm) rests on the inside face of the wall,
// which is what SG1 f needs; physics.rampAngle() bends the plate up from its bottom edge there.
// Same pose as the `start` line of the route file.
const START = { x: 10.25, y: 70.205, heading: Math.PI };
const pose = { ...START };  // drawing-frame inches, heading CCW from +x

function applyPose() {
  const p = toScene(pose.x, pose.y, 0);
  robot.group.position.copy(p);
  robot.group.rotation.set(0, pose.heading, 0);
}
applyPose();

// studio mode: robot alone on a plain floor, for comparing against the notebook photos
const studioFloor = new THREE.Mesh(new THREE.CircleGeometry(90, 64), new THREE.MeshStandardMaterial({ color: 0xb9b3a6, roughness: 0.9 }));
studioFloor.rotation.x = -Math.PI / 2; studioFloor.position.y = -0.01; studioFloor.receiveShadow = true; studioFloor.visible = false; scene.add(studioFloor);
function studio(on) {
  field.group.visible = !on; objectRoot.visible = !on; studioFloor.visible = on;
  studioFloor.position.x = robot.group.position.x; studioFloor.position.z = robot.group.position.z;
  scene.background.set(on ? 0x7d8590 : 0x12161c); scene.fog.color.set(on ? 0x7d8590 : 0x12161c);
  $('btn-studio').classList.toggle('on', on);
  studio.on = on;
}

// size-limit helpers: 18 in start cube and 50 in height plane (R3 / SG1 / SG3)
const limits = new THREE.Group(); limits.visible = false; scene.add(limits);
{
  const cube = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(18, 18, 18)), new THREE.LineBasicMaterial({ color: 0xf5c518 }));
  cube.position.y = 9; limits.add(cube);
  const tall = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(24, 50, 24)), new THREE.LineBasicMaterial({ color: 0x5ad1ff, transparent: true, opacity: 0.6 }));
  tall.position.y = 25; limits.add(tall);
}

// ---------- panels: minimise buttons, version list ----------
let settings = null;      // the Settings page (settings.js), set up once the renderer and the page exist
let editor = null;        // the Route menu's Edit mode (route-editor.js), set up at the same time
let robotLink = null;     // the real robot beside the simulator (robot-link.js, desktop app only)
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
// The side menu down the left edge
// has one button per page; the version number at the top right opens the version history. Only one page is open
// at a time; the same button again, the page's own x, or Esc closes it. A closed page carries the class `min`
// (the score and measurement tables are only filled in while shown). Nothing else closes a page, so it stays
// open while driving.
const pages = [...document.querySelectorAll('section.page')], menus = [...document.querySelectorAll('[data-page]')];
let openPage = null;
function placePage() {
  // the bar and status strip are measured, because the status strip grows when its message runs to two lines
  const bar = $('bar').getBoundingClientRect(), strip = $('status-line').getBoundingClientRect();
  document.documentElement.style.setProperty('--bar-h', bar.height + 'px');
  document.documentElement.style.setProperty('--strip-h', strip.height + 'px');
  const p = openPage && $(openPage);
  if (!p) return;
  // A page stands beside the side menu (its place in the style sheet). Two stand at the right edge instead: the
  // Route page in Edit mode (class wide), clear of the field it edits, and the version history, under its button.
  const w = p.offsetWidth || 340, right = p.classList.contains('wide') || openPage === 'p-version';
  p.style.left = right ? Math.max(8, window.innerWidth - w - 8) + 'px' : '';
}
// The side menu folds down to its pictures and opens out again (its top button, or M). It starts folded in a
// narrow window; after that the choice is kept.
function foldRail(closed) { document.body.classList.toggle('rail-closed', closed); store.set('hud:rail', closed ? 'closed' : 'open'); resize(); }
document.body.classList.toggle('rail-closed', (store.get('hud:rail') ?? (window.innerWidth < 900 ? 'closed' : 'open')) === 'closed');
$('rail-fold').addEventListener('click', () => foldRail(!document.body.classList.contains('rail-closed')));
$('rail-reset').addEventListener('click', () => $('btn-reset').click());
$('rail-hard-reset').addEventListener('click', () => { sessionStorage.setItem('skip-title', '1'); location.reload(); });   // straight back in, no title screen
$('rail-title').addEventListener('click', () => title.show());
for (const p of pages) {
  const x = document.createElement('button'); x.className = 'x'; x.textContent = '×'; x.title = 'Close (Esc)'; x.setAttribute('aria-label', 'Close this page');
  x.addEventListener('click', () => showPage(null)); p.querySelector('header')?.append(x);
}
function showPage(id) {
  openPage = id && id !== openPage ? id : null;
  for (const p of pages) p.classList.toggle('min', p.id !== openPage);
  for (const b of menus) { const on = b.dataset.page === openPage; b.classList.toggle('on', on); b.setAttribute('aria-expanded', String(on)); }
  placePage();
  if (openPage === 'p-measure') refreshMeasure();
  if (openPage === 'p-score') refreshScore();
}
for (const b of menus) { b.setAttribute('aria-expanded', 'false'); b.addEventListener('click', () => showPage(b.dataset.page)); }
window.addEventListener('resize', placePage);
new ResizeObserver(placePage).observe($('bar')); new ResizeObserver(placePage).observe($('status-line'));
// A button that has just been clicked would keep the keyboard focus, and Space (the Score key) would then press
// it again. Every button gives the focus back, so driving keys work the same with a page open.
document.addEventListener('click', (e) => { e.target.closest?.('button')?.blur(); });
$('btn-version').textContent = VERSIONS[0].v;
$('version-list').innerHTML = VERSIONS.map((e, i) => `<li class="${i ? '' : 'now'}"><b>${e.v}</b>${i ? '' : ' (this version)'} · ${e.date}<br>${e.notes}</li>`).join('');

// ---------- measurements ----------
const fmt = (v, d = 2) => v.toFixed(d);
function refreshMeasure() {
  if ($('p-measure').classList.contains('min')) return;      // the measurement walks every vertex, so only when shown
  const m = robot.measure();
  const rows = [
    ['Length (now)', fmt(m.length)], ['Width (now)', fmt(m.width)], ['Height (now)', fmt(m.height)],
    ['Front of robot (x)', fmt(m.maxX)], ['Rear of robot (x)', fmt(m.minX)],
    ['Lift carriage rise', fmt(robot.liftHeight(robot.state.liftDeg))],
    ['Track width', fmt(ROBOT.drivetrain.trackWidth.value)], ['Wheel diameter', fmt(ROBOT.drivetrain.wheelDiameter.value, 3)],
    ['Wheelbase (omni to omni)', fmt(ROBOT.drivetrain.frontOmniX.value - ROBOT.drivetrain.rearOmniX.value)],
    ['Fits 18 in cube', m.length <= 18 && m.width <= 18 && m.height <= 18 ? 'yes' : 'NO'],
    ['Under 50 in', m.height <= 50 ? 'yes' : 'NO'],
    ['Parts intersecting', String(robot.overlaps().length)],
    ...(physics ? (() => { const c = physics.centreOfMass(); return [['Centre of mass, behind centre (assumed weights)', fmt(-c.x)], ['Centre of mass, height (assumed weights)', fmt(c.h)]]; })() : []),
    ['Field inside', fmt(FIELD.insideWallToWall)],
  ];
  $('measure').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
}

// ---------- mechanisms: sliders, presets, keys ----------
const liftRate = ROBOT.lift.maxMotorDeg.value / ROBOT.lift.fullRaiseSeconds.value;   // motor degrees per second going up
const liftDownRate = ROBOT.lift.maxMotorDeg.value / ROBOT.lift.fullLowerSeconds.value;   // and coming down, which is quicker
const clawRate = 150;                                                                // claw pivot degrees per second (display rate, not measured)
const target = { lift: null, claw: null };            // where a preset is driving the lift and claw; null = hold
const showMech = () => {
  $('lift').value = robot.state.liftDeg; $('lift-o').textContent = Math.round(robot.state.liftDeg) + '°';
  $('claw').value = robot.state.clawDeg; $('claw-o').textContent = robot.state.clawDeg.toFixed(1) + '°';
};
$('lift').addEventListener('input', (e) => { if (autoHasIt()) { showMech(); return; } target.lift = null; robot.setLift(parseFloat(e.target.value)); showMech(); refreshMeasure(); });
$('claw').addEventListener('input', (e) => { if (autoHasIt()) { showMech(); return; } target.claw = null; robot.setClaw(parseFloat(e.target.value)); showMech(); refreshMeasure(); });
function setMech(lift, claw) { target.lift = target.claw = null; robot.setLift(lift); robot.setClaw(claw); showMech(); refreshMeasure(); }

// Scoring presets. Heights come from the manual's Goal drawings (p134) and the Pin / Cup sizes (p132-133).
const SEAT0 = (() => { robot.setClaw(90); const y = robot.pinSeat().position.y; robot.setClaw(0); return y; })();   // held Pin's middle, claw up, lift down
const TRAVEL = robot.liftHeight(ROBOT.lift.maxMotorDeg.value);
const UNIT = CUP_DIMS.height + (PIN_DIMS.height - 2 * PIN_DIMS.halfHeight);          // each Cup + Pin added to a stack raises it this much
const GOAL = {
  alliance: { name: 'Alliance Goal', top: GOAL_DIMS.capHeight },
  neutral: { name: 'Neutral Goal', top: GOAL_DIMS.neutralPlinth + GOAL_DIMS.capHeight },
  tall: { name: 'Midfield Goal', top: GOAL_DIMS.tallPlinth + GOAL_DIMS.capHeight },
};
const CLEARANCE = 0.6;                                // gap left under the held object before letting go
const STEP = UNIT / 2;                                // each Pin or Cup added to a stack raises its top by about this (3.56 in)
const NEST = PIN_DIMS.height / 2 - PIN_DIMS.halfHeight + CUP_DIMS.height / 2;       // Pin middle to Cup middle when nested
const MAXDEG = ROBOT.lift.maxMotorDeg.value;
// From the team code: the lift goes to 200 motor degrees before the claw swings up with something in it
// (controls.cpp:22 kRollerLiftClearance), and after letting go on a stack the routines raise the lift about
// 220 degrees to come off it (main.cpp:437-440 lift 200 -> 420, :461-463 lift 450 -> 650).
const LIFT_CLEAR = 200, DISENGAGE = 220;
const aim = { ok: false, off: 0, goal: null, pick: false };        // what the raised claw is over (filled in by updateAim)
const preset = { goal: null, nudge: 0, note: '', at: null, stack: null, manual: false };
const held = () => physics?.carried() ?? [];
const upOf = (o) => new THREE.Vector3(0, 1, 0).applyQuaternion(o.mesh.quaternion).y;
const goalType = (g) => Object.keys(GOAL).find((k) => Math.abs(GOAL[k].top - g.userData.height) < 0.2);
// What stands on a Goal right now: the height of its top, whether that top is the Goal, a Pin or a Cup, and the counts.
function stackTop(goal) {
  const st = { top: goal.userData.height, kind: 'goal', pins: 0, cups: 0 };
  for (const o of objects) {
    if (o.carried) continue;
    const q = o.mesh.position, up = upOf(o);
    if (Math.abs(up) < 0.8 || Math.hypot(q.x - goal.position.x, q.z - goal.position.z) > 1.2) continue;
    const len = o.kind === 'pin' ? PIN_DIMS.height : CUP_DIMS.height, top = Math.max(q.y, q.y + up * len);
    if (top < goal.userData.height) continue;
    if (o.kind === 'pin') st.pins++; else st.cups++;
    if (top > st.top) { st.top = top; st.kind = o.kind; }
  }
  return st;
}
function nearestGoal(type) {
  robot.group.updateMatrixWorld(true);
  const p = robot.pinSeat().position.clone().applyMatrix4(robot.group.matrixWorld);
  let best = null, bestD = 60;
  for (const g of Object.values(field.goals)) { if (goalType(g) !== type) continue; const d = Math.hypot(p.x - g.position.x, p.z - g.position.z); if (d < bestD) { bestD = d; best = g; } }
  return best;
}
// Lift and claw to scoring height. The height is worked out from what really stands on the Goal (the one under the
// claw, else the nearest of that kind) and from what the claw holds, so the same key works for every stack level.
function applyPreset() {
  const g = GOAL[preset.goal]; if (!g) return;
  preset.at = aim.goal && goalType(aim.goal) === preset.goal ? aim.goal : nearestGoal(preset.goal);
  const st = preset.stack = preset.at ? stackTop(preset.at) : { top: g.top, kind: 'goal', pins: 0, cups: 0 };
  const below = physics?.heldReach().below || PIN_DIMS.height / 2;      // lowest point of what the claw holds, under the Pin seat
  const rise = st.top + CLEARANCE + below - SEAT0 + preset.nudge * STEP;
  preset.note = rise > TRAVEL + 0.01 ? ' — higher than the lift reaches' : '';
  preset.manual = false;
  target.lift = THREE.MathUtils.clamp(rise, 0, TRAVEL) / TRAVEL * MAXDEG;
  target.claw = ROBOT.claw.angles.value.up;
}
let releasePulse = 0, scoring = false, flash = { text: '', until: 0 };
const say = (text, seconds = 3) => { flash = { text, until: performance.now() + seconds * 1000 }; };
const setGoal = (type) => { grab.primed = false; preset.goal = type; preset.nudge = 0; applyPreset(); };
// Standing pick-up, in two presses like the team's `pickup_stand` on button Y (controls.cpp:75-125). First press:
// claw to its highest angle with the lift at its clearance height, so it passes over a standing Pin. Second press:
// claw down to 90 degrees and lift down, rollers in, and the Pin comes up into the claw with its Cup.
// (The team code swings down through 62.5 degrees and back to 90; here it goes from the highest angle to 90.)
const grab = { primed: false, t: 0, check: false };
const macros = {
  stow() { grab.primed = false; preset.goal = null; preset.nudge = 0; target.lift = 0; target.claw = 0; afterScore(); say(latch.intake > 0 ? 'Intake pose, intake running: drive at a Pin or a Cup.' : 'Intake pose: hold <kbd>E</kbd> (or click In) and drive at a Pin or a Cup.'); },
  grab() {
    preset.goal = null; afterScore();
    if (held().some((c) => c.kind === 'pin')) { say('The claw already holds a Pin.'); return; }
    if (!grab.primed || robot.state.clawDeg < 100) {
      grab.primed = true;
      target.claw = ROBOT.claw.angles.value.fullUp; target.lift = LIFT_CLEAR;
      say('Claw at its highest angle. Back it over a standing Pin and Cup until the ring is green, then <kbd>2</kbd> again.', 5);
    } else {
      grab.primed = false; grab.check = true;
      grab.t = (robot.state.clawDeg - ROBOT.claw.angles.value.up) / clawRate + 0.5;   // rollers in on the way down and half a second more (controls.cpp:88-92)
      target.claw = ROBOT.claw.angles.value.up; target.lift = 0;
    }
  },
  alliance() { setGoal('alliance'); },
  neutral() { setGoal('neutral'); },
  tall() { setGoal('tall'); },
  up() { preset.goal ??= 'alliance'; preset.nudge = Math.min(preset.nudge + 1, 14); applyPreset(); },
  down() { preset.goal ??= 'alliance'; preset.nudge = Math.max(preset.nudge - 1, -3); applyPreset(); },
  release() { releasePulse = 0.3; },
  // Score: the team's "disengage stack" (controls.cpp:204-208, B button) - claw rollers out and lift up together,
  // so the object is pushed down onto the Goal while the claw rises off it.
  score(fromPad = false) {
    if (!held().some((c) => c.state === 'held')) { say('Nothing in the claw to score.'); return false; }
    if (robot.state.clawDeg < 45) { say('Raise the claw over a Goal first: <kbd>3</kbd> <kbd>4</kbd> <kbd>5</kbd>.'); return false; }
    releasePulse = 0.3; preset.goal = null; preset.nudge = 0;
    // The rollers switch to outtake and stay there (the Out button lights) until the next pose is chosen, so an
    // intake that was latched in cannot pull the object straight back. A gamepad holds its own buttons instead.
    if (!fromPad) { if (!latch.fromScore) latch.before = latch.intake; setRollers(-1); latch.fromScore = true; }
    target.lift = Math.min(MAXDEG, robot.state.liftDeg + DISENGAGE);
    say('Let go and lifted clear. Drive forward off the stack, then <kbd>1</kbd> for the intake pose.', 4);
    return true;
  },
  toggle() { turnToggle(); },
};
const timeUp = () => { say('Time is up, so the robot is stopped. <b>Reset</b> (top left) starts again.', 4); refreshStatus(); };
// While Auto Skills is running the route file has the robot: the driver's presets, keys and sliders are locked
// out (a stray press used to move the lift or claw under the route and wreck the run).
const autoHasIt = () => { if (!auto.active) return false; say('Auto Skills is running. Stop it to drive.', 2); return true; };
document.querySelectorAll('[data-macro]').forEach((b) => b.addEventListener('click', () => { if (run.over) timeUp(); else if (!autoHasIt()) { macros[b.dataset.macro](); refreshStatus(); } b.blur(); }));
const macroKeys = { 1: 'stow', 2: 'grab', 3: 'alliance', 4: 'neutral', 5: 'tall', '[': 'down', ']': 'up', x: 'toggle' };

// Intake and claw rollers run together, either way (controls.cpp:139-146). The buttons latch a direction on; the
// keys run it while held.
const latch = { intake: 0, before: 0, fromScore: false };
function setRollers(v) { latch.intake = v; $('btn-intake').classList.toggle('on', v > 0); $('btn-out').classList.toggle('on', v < 0); }
function setLatch(v) { latch.fromScore = false; setRollers(latch.intake === v ? 0 : v); }
// after a Score the rollers were left on outtake: choosing the next pose puts them back the way they were
function afterScore() { if (latch.fromScore) { latch.fromScore = false; setRollers(latch.before > 0 ? 1 : 0); } }
$('btn-intake').addEventListener('click', (e) => { if (run.over) timeUp(); else setLatch(1); e.currentTarget.blur(); });
$('btn-out').addEventListener('click', (e) => { if (run.over) timeUp(); else setLatch(-1); e.currentTarget.blur(); });
// Match loading: what the drive team feeds at the Loader (RSC2 e: "separately or nested")
const loadMode = { v: 'both' };
document.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => { loadMode.v = b.dataset.load; document.querySelectorAll('[data-load]').forEach((x) => x.classList.toggle('on', x === b)); b.blur(); }));
$('btn-limits').addEventListener('click', (e) => { limits.visible = !limits.visible; e.target.classList.toggle('on', limits.visible); });
$('btn-studio').addEventListener('click', () => studio(!studio.on));
$('btn-zones').addEventListener('click', (e) => { field.zones.visible = !field.zones.visible; e.target.classList.toggle('on', field.zones.visible); });
let follow = false;
$('btn-follow').addEventListener('click', (e) => { follow = !follow; e.target.classList.toggle('on', follow); });

// ---------- views ----------
const views = {
  iso: () => [new THREE.Vector3(-150, 150, 190), new THREE.Vector3(0, 0, 0)],
  top: () => [new THREE.Vector3(0, 330, 0.01), new THREE.Vector3(0, 0, 0)],
  driver: () => [new THREE.Vector3(-FIELD.insideWallToWall / 2 - 34, 62, 14), new THREE.Vector3(-10, 4, 0)],   // standing in the red Alliance Station
  robot: () => rel(-26, 20, 30), side: () => rel(0, 9, -46, 9), rear: () => rel(-46, 10, 0, 9), front: () => rel(46, 10, 0, 9),
};
function rel(fx, up, rz, lookY = 8) { // camera offset in the robot's own frame
  const c = robot.group.position.clone();
  const off = new THREE.Vector3(fx, up, rz).applyQuaternion(robot.group.quaternion);
  return [c.clone().add(off), c.clone().setY(lookY)];
}
function setView(name) {
  const [p, t] = views[name]();
  camera.position.copy(p); controls.target.copy(t); controls.update();
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === name));
}
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
setView('iso');

// ---------- driving ----------
// The driver's sticks go through the team's own response curve (controller.cpp:15-17, 311-315, 704-724 and
// drivetrain.cpp:94-109): a 5-count deadzone, then output = 20 + 107 * n^2, forward cut by half the turn command,
// left = forward + turn, right = forward - turn, scaled back if either passes 127.
const STICK = { max: 127, deadzone: 5, minOutput: 20, steeringWeight: 0.5 };
function stickCurve(raw) {
  const mag = Math.abs(raw);
  if (mag <= STICK.deadzone) return 0;
  const n = Math.min(1, (mag - STICK.deadzone) / (STICK.max - STICK.deadzone));
  return Math.sign(raw) * Math.trunc(STICK.minOutput + (STICK.max - STICK.minOutput) * n * n);
}
function driveMix(rawForward, rawTurn) {
  const turn = stickCurve(rawTurn);
  const forward = Math.trunc(stickCurve(rawForward) * (1 - STICK.steeringWeight * Math.abs(turn) / STICK.max));
  let left = forward + turn, right = forward - turn;
  const m = Math.max(Math.abs(left), Math.abs(right));
  if (m > STICK.max) { left *= STICK.max / m; right *= STICK.max / m; }
  return { left, right };
}
const keys = new Set();
// The two sliders keep the keyboard focus after being dragged, which used to swallow every key until something
// else was clicked. They give it up when let go, and keys are only left alone while typing in a text box.
for (const id of ['lift', 'claw']) for (const ev of ['change', 'pointerup']) $(id).addEventListener(ev, (e) => e.target.blur());
const typing = (el) => el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable || (el.tagName === 'INPUT' && el.type !== 'range' && el.type !== 'checkbox');
window.addEventListener('keydown', (e) => {
  if (title.on) return;                       // nothing drives the robot behind the title screen
  if (typing(e.target) || e.ctrlKey || e.metaKey) return;
  const k = e.key.toLowerCase();
  if (!keys.has(k) && macroKeys[k] && !run.over && !auto.active) macros[macroKeys[k]]();
  keys.add(k);
  if (k === 'h') { document.body.classList.toggle('clean'); resize(); }   // hide / show the top bar, side menu, status line and open page
  if (k === 'm') foldRail(!document.body.classList.contains('rail-closed'));   // side menu: pictures only / with names
  if (k === 'escape' && openPage) showPage(null);
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); if ('rftg'.includes(e.key.toLowerCase())) refreshMeasure(); });
window.addEventListener('blur', () => keys.clear());
const D = ROBOT.drivetrain;
const wheelR = D.wheelDiameter.value / 2;
const topSpeed = D.motorCartridgeRpm.value * D.externalRatio.value / 60 * Math.PI * D.wheelDiameter.value; // in/s at free speed
const stick = { forward: 0, turn: 0 };      // virtual sticks, -127..127 (turn > 0 = clockwise, like the right stick pushed right)
const drive = { v: 0, w: 0 };
const KEY_RAMP = 127 / 0.28;                 // a held key pushes its stick to the stop in about a quarter of a second
const edge = {};                              // gamepad button edges
function readInputs(dt) {
  const half = keys.has('shift') ? 0.5 : 1;   // Shift = half stick, for fine moves
  const kf = ((keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0)) * 127 * half;
  const kt = ((keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0)) * 127 * half;
  const ramp = (cur, goal) => cur + THREE.MathUtils.clamp(goal - cur, -KEY_RAMP * dt, KEY_RAMP * dt);
  stick.forward = ramp(stick.forward, kf); stick.turn = ramp(stick.turn, kt);
  const out = { forward: stick.forward, turn: stick.turn, intake: keys.has('q') ? -1 : keys.has('e') ? 1 : 0, lift: (keys.has('r') ? 1 : 0) - (keys.has('f') ? 1 : 0), claw: (keys.has('t') ? 1 : 0) - (keys.has('g') ? 1 : 0), score: keys.has(' ') };
  // A connected gamepad uses the team's layout (controller.cpp:105-215): left stick forward, right stick turn,
  // R1 intake in, R2 out, L1 / L2 lift, D-pad up / right / down claw angles, B score (rollers out + lift up while
  // held), Y standing-Pin pick-up.
  // The real robot's controller (robot-link.js) comes first, while the robot is in Driver control.
  const pad = robotLink?.pad() || navigator.getGamepads?.().find((p) => p && p.connected);
  if (pad) {
    const ax = (i) => Math.round((pad.axes[i] ?? 0) * 127), b = (i) => !!pad.buttons[i]?.pressed;
    const press = (i) => { const now = b(i), was = edge[i]; edge[i] = now; return now && !was; };
    if (Math.abs(ax(1)) > STICK.deadzone || Math.abs(ax(2)) > STICK.deadzone) { out.forward = -ax(1); out.turn = ax(2); }
    if (b(5)) out.intake = 1; if (b(7)) out.intake = -1;
    if (b(4)) out.lift = 1; if (b(6)) out.lift = -1;
    if (!run.over) {
      if (press(12)) { target.claw = ROBOT.claw.angles.value.fullUp; } if (press(15)) { target.claw = ROBOT.claw.angles.value.up; } if (press(13)) { target.claw = 0; }
      if (b(1)) out.score = true; if (press(3)) macros.grab();
    }
  }
  return out;
}
let scoreWas = false, waiting = false, stalled = 0;

let physics = null;
function stepDrive(dt) {
  const inp = run.over || physics?.tip().over || auto.active ? { forward: 0, turn: 0, intake: 0, lift: 0, claw: 0, score: false } : readInputs(dt);
  let vl, vr;                                                                       // wheel surface speeds the motors are asked for
  if (auto.active) { vl = auto.v - auto.w * D.trackWidth.value / 2; vr = auto.v + auto.w * D.trackWidth.value / 2; }   // the route file is driving
  else { const { left, right } = driveMix(inp.forward, inp.turn); vl = left / STICK.max * topSpeed; vr = right / STICK.max * topSpeed; }
  drive.v = (vl + vr) / 2; drive.w = (vr - vl) / D.trackWidth.value;               // w > 0 = counter-clockwise from above
  if (physics?.robot) { physics.slip = noise.on ? noise.slip : 0; physics.driveRobot(drive.v, drive.w, dt); }
  else if (drive.v || drive.w) {
    pose.heading += drive.w * dt;
    pose.x += Math.cos(pose.heading) * drive.v * dt; pose.y += Math.sin(pose.heading) * drive.v * dt;
    const lim = 9.5; pose.x = THREE.MathUtils.clamp(pose.x, lim, FIELD.insideWallToWall - lim); pose.y = THREE.MathUtils.clamp(pose.y, lim, FIELD.insideWallToWall - lim);
    applyPose();
  }
  // mechanisms
  releasePulse = Math.max(0, releasePulse - dt);
  // Score: a tap lets go and raises the lift 220 degrees; holding it keeps the rollers out and the lift rising,
  // like holding B on the team's controller.
  if (inp.score && !scoreWas) scoring = macros.score(!keys.has(' '));
  if (inp.score && scoring) { releasePulse = Math.max(releasePulse, 0.05); target.lift = Math.min(MAXDEG, Math.max(target.lift ?? 0, robot.state.liftDeg + liftRate * 0.06)); }
  if (!inp.score) scoring = false;
  scoreWas = inp.score;
  const carrying = held().length > 0;
  robot.state.intake = auto.active ? auto.intake : inp.intake || latch.intake;
  // claw rollers: with the intake, out while scoring, and a slow hold-in turn while carrying (the team's
  // "persistent intake", controller.cpp:114-120)
  if (grab.t > 0) { grab.t = Math.max(0, grab.t - dt); if (grab.t === 0 && grab.check) { grab.check = false; if (!held().some((c) => c.kind === 'pin')) say('Nothing was under the claw. <kbd>2</kbd> raises it again.'); } }
  robot.state.rollers = releasePulse > 0 ? -1 : grab.t > 0 ? 1 : robot.state.intake || (carrying ? 0.25 : grab.primed ? 0.15 : 0);
  // a route step sets the claw rollers directly; "hold" is the persistent intake, full speed from 100 up
  if (auto.active) robot.state.rollers = auto.hold > 0 ? (auto.hold >= 100 ? 1 : auto.hold / 127) : auto.rollers;
  if (inp.lift) { target.lift = null; preset.manual = true; }
  if (inp.claw) target.claw = null;
  const before = robot.state.liftDeg + robot.state.clawDeg * 1000, lift0 = robot.state.liftDeg, claw0 = robot.state.clawDeg;
  const toward = (cur, goal, rate) => cur + THREE.MathUtils.clamp(goal - cur, -rate * dt, rate * dt);
  // with something in the claw, the lift clears 200 degrees before the claw swings up (controls.cpp:188-199)
  const clearFirst = !auto.active && !inp.lift && !inp.claw && carrying && target.claw !== null && target.claw > robot.state.clawDeg && robot.state.clawDeg < 60 && robot.state.liftDeg < LIFT_CLEAR - 1;
  if (clearFirst) target.lift = Math.max(target.lift ?? 0, LIFT_CLEAR);
  // nothing leaves the intake pose while an object is still on its way through the robot to the claw
  const incoming = robot.state.clawDeg < 8 && robot.state.liftDeg < 150 && held().some((c) => c.state === 'transit');
  waiting = incoming && (inp.lift > 0 || inp.claw > 0 || (target.lift ?? 0) > robot.state.liftDeg || (target.claw ?? 0) > robot.state.clawDeg);
  if (waiting) { /* hold still until it arrives */ }
  else if (inp.lift) robot.setLift(robot.state.liftDeg + inp.lift * (inp.lift > 0 ? liftRate : liftDownRate) * dt);
  else if (target.lift !== null) { robot.setLift(toward(robot.state.liftDeg, target.lift, target.lift > robot.state.liftDeg ? liftRate : liftDownRate)); if (Math.abs(robot.state.liftDeg - target.lift) < 0.5) target.lift = null; }
  if (waiting) { /* hold still until it arrives */ }
  else if (inp.claw) robot.setClaw(robot.state.clawDeg + inp.claw * clawRate * dt);
  else if (target.claw !== null && !clearFirst) { robot.setClaw(toward(robot.state.clawDeg, target.claw, clawRate)); if (Math.abs(robot.state.clawDeg - target.claw) < 0.05) target.claw = null; }
  // what the claw holds never goes through the tiles: the lift gives way by however much the lowest end needs
  if (carrying && robot.state.clawDeg > 8 && physics) {
    const seat = robot.pinSeat(), low = seat.position.y - seat.axis.y * physics.heldReach().below - 1.58 * Math.abs(seat.axis.x);
    if (low < 0.2) robot.setLift(robot.state.liftDeg + (0.2 - low) / TRAVEL * MAXDEG);
  }
  // The lift and the claw pivot stop where the claw, or what it holds, would go into a Goal or a wall. (If it is
  // already touching one, the move is allowed - otherwise it could never back out.)
  stalled = Math.max(0, stalled - dt);
  if (physics && (robot.state.liftDeg !== lift0 || robot.state.clawDeg !== claw0) && physics.mechBlocked()) {
    const lift1 = robot.state.liftDeg, claw1 = robot.state.clawDeg;
    robot.setLift(lift0); robot.setClaw(claw0);
    if (physics.mechBlocked()) { robot.setLift(lift1); robot.setClaw(claw1); } else stalled = 0.6;
  }
  if (robot.state.liftDeg + robot.state.clawDeg * 1000 !== before) showMech();
  robot.animate(dt, vl * dt / wheelR, vr * dt / wheelR);
  robot.setRampAngle(physics ? physics.rampAngle(robot.ramp) : robot.ramp.rest);
  limits.position.copy(robot.group.position); limits.quaternion.copy(robot.group.quaternion);
}

// ---------- Toggles ----------
// Two ways a Toggle is turned here. The newer one is the spinning flippers, further down. The older one is this:
// the flipper arms are passive (team notebook slide 641; the same idea as the "finger" toggle mechanisms on other
// Override robots): driving a bumper into a Toggle pushes its top away from the field and turns it one face.
// Each arm gives one push per approach, so coming in square turns it once and coming in at an angle - one arm,
// then the other - turns it twice. From the starting position two pushes bring the quadrant's own colour inside
// (p142), which is why the team's routine turns a Toggle twice (main.cpp `toggle`).
// The round bumpers this was written for are off the robot (2026-11-25) and whether the new flippers still turn
// a Toggle when the robot simply drives into it was not known. It does not,
// so the passive push is switched off in stepToggles(); what is left of it here is the touch test.
const BUMPERS = [-1, 1].map((s) => new THREE.Vector3(ROBOT.extras.flipperTipX.value - 0.3, 0, s * (ROBOT.intake.armHalfSpacing.value + 0.14)));
// The bumpers meet the Toggle on the edge between two colours, which faces the field 30 degrees below level:
// 1.44 in from the axis, so 1.25 in toward the field. (This was 0.5 + 1.44, as if the edge were level with the axis.)
const TOUCH = 0.5 + 1.25, CLEAR = TOUCH + 0.8;        // bumper radius + how far the edge stands in from the axis; distance to re-arm
const arms = BUMPERS.map(() => ({ armed: true }));
// The Toggle a point on the robot is at: within `reach` inches of its axis, measured into the field.
function nearToggle(local, reach) {
  robot.group.updateMatrixWorld(true);
  const p = local.clone().applyMatrix4(robot.group.matrixWorld);
  for (const [id, tg] of Object.entries(field.toggles)) {
    const inward = new THREE.Vector3(-tg.position.x, 0, -tg.position.z).normalize();
    const d = p.clone().sub(tg.position).setY(0);
    const depth = d.dot(inward), along = d.clone().addScaledVector(inward, -depth).length();
    if (along < TOGGLE_DIMS.length / 2 + 0.5 && depth > -2 && depth < reach) return { id, depth };
  }
  return null;
}
const bumperAtToggle = (i) => nearToggle(BUMPERS[i], CLEAR);
const toggleInReach = () => { for (let i = 0; i < 2; i++) { const h = bumperAtToggle(i); if (h && h.depth < TOUCH) return h.id; } return null; };
const THIRD = Math.PI * 2 / 3;
// Turn a Toggle by a number of faces (1 = 120 degrees), top away from the field. A whole number leaves it seated
// on a face; anything else leaves it between faces, where it counts as neutral (SC4).
function spinToggle(id, faces) {
  const tg = field.toggles[id]; if (tg.userData.turning) return false;
  const dir = tg.userData.inwardIsPlusZ ? -1 : 1;
  tg.userData.turning = { from: tg.userData.rotor.rotation.x, to: tg.userData.rotor.rotation.x + dir * faces * THIRD, t: 0 };
  return true;
}
const pushToggle = (id) => spinToggle(id, 1);
// Is the Toggle resting on a face (within 3 % of one)? Sets its state; `snap` also puts it exactly on the face.
function seatToggle(tg, snap) {
  const k = tg.userData.rotor.rotation.x / THIRD, face = Math.round(k), seated = Math.abs(k - face) < 0.03;
  if (seated && snap) tg.setState(face); else if (seated) tg.userData.state = ((face % 3) + 3) % 3;
  tg.userData.unseated = !seated;
  const key = seated ? `face ${tg.userData.state}` : 'between';
  if (key !== tg.userData.seatKey) {
    tg.userData.seatKey = key;
    say(seated ? `Toggle now shows <b>${tg.colorFacing(tg.userData.inwardIsPlusZ)}</b> to the field. It counts once the robot is clear of it.` : 'Toggle is between faces, so it counts as neutral until it is turned onto one.');
  }
}
// ---------- spinning flippers ----------
// The spinning flippers. A bar with a paddle on each
// end turns on a shaft at the front of each flipper arm, chained to the intake (robot.js). So the bars turn
// whenever the intake runs, and a paddle sweeping past a Toggle turns it.
//   - How fast: 6 rad/s, about one turn a second - a 200 rpm intake motor through the 3.5 : 1 the robot code
//     gives (intake.cpp:3). The motor's cartridge is not in any file (A57).
//   - `toggle` in a route file is intake.toggle(-1): the motor turns 315 degrees, so the bars turn a quarter.
//   - A paddle pushes a Toggle while its bar is within 45 degrees of level, and that pass turns the Toggle one
//     face. Two quarter-turns from upright are one face and four are two - what the team's `toggle` routine
//     does with its four calls, and what each `toggle` step did here before (half a face).
//   - Which way (checked on the real robot): running the intake INWARD, the paddle at the Toggle comes up from
//     below and lifts the Toggle's edge nearest the field, so that face rolls up and over toward the wall (blue,
//     then red, from the start: two passes to red); running it outward turns it back. A `toggle` step runs them inward, the opposite way to a plain
//     intake.toggle() (robot::skills_toggle_direction in robot-copy include/robot/intake.hpp).
//   - In reach: the shaft within a paddle's length of the Toggle's edge. The robot does not have to touch it.
const FLIP = { reach: ROBOT.extras.flipperPaddleReach.value + 1.25, rate: 6.0, quarter: 0.3, window: Math.PI / 4 };
const SPINNERS = [-1, 1].map((s) => new THREE.Vector3(ROBOT.extras.flipperAxisX.value, 0, s * (ROBOT.intake.armHalfSpacing.value + 0.64)));
const flip = { angle: 0, job: 0, driving: null };
const flipperReach = () => { for (const p of SPINNERS) { const h = nearToggle(p, FLIP.reach); if (h) return h.id; } return null; };
// How much of a turn from 0 to `a` is spent pushing: 90 degrees out of every half-turn, centred on level.
const pushing = (a) => { const n = Math.floor(a / Math.PI); return n * (Math.PI / 2) + Math.min(Math.max(a - n * Math.PI - FLIP.window, 0), Math.PI / 2); };
function stepFlippers(dt) {
  let d = -robot.state.intake * FLIP.rate * dt;
  if (flip.job > 0) { const j = Math.min(flip.job, Math.PI / 2 / FLIP.quarter * dt); flip.job -= j; d -= j; }   // a toggle job runs the inward way
  const from = flip.angle; flip.angle += d;
  if (d) robot.setFlipper(flip.angle);
  const id = d ? flipperReach() : null, tg = id ? field.toggles[id] : null;
  const turned = tg && !tg.userData.turning ? pushing(from) - pushing(flip.angle) : 0;   // + when the flippers turn the inward way
  if (turned) {
    tg.userData.rotor.rotation.x += (tg.userData.inwardIsPlusZ ? -1 : 1) * turned * THIRD / (Math.PI / 2);
    flip.driving = tg; seatToggle(tg, false);
  } else if (flip.driving) { if (!flip.driving.userData.turning) seatToggle(flip.driving, true); flip.driving = null; }
}
function turnToggle() {      // X: half a turn of the flippers, which is one paddle past the Toggle and one face
  if (!flipperReach()) say('No Toggle in reach of the flippers: drive up to a Toggle on the wall. The flippers turn anyway.');
  flip.job += Math.PI;
}
function stepToggles(dt) {
  stepFlippers(dt);
  // Driving into a Toggle no longer turns it. It did, one face per ram, while the robot had its passive flipper
  // tips. With the spinning flippers, a robot that simply drives into one turns nothing.
  // So only the spinning flippers turn a Toggle, and the robot may press against one to square itself.
  for (const tg of Object.values(field.toggles)) {
    const turn = tg.userData.turning; if (!turn) continue;
    turn.t = Math.min(1, turn.t + dt / 0.35);
    const s = turn.t * turn.t * (3 - 2 * turn.t);
    tg.userData.rotor.rotation.x = turn.from + (turn.to - turn.from) * s;
    if (turn.t >= 1) { tg.userData.turning = null; tg.userData.seatKey = null; seatToggle(tg, true); }
  }
}

// ---------- match loading (RSC2 d-e, RSC4 b: 3 red/yellow Pins, 4 blue/yellow Pins and 7 Cups, red Loaders only) ----------
// Drive the intake up to a red Loader with the intake running and the drive team feeds one Cup with a Pin in it at a
// time. Loading pace and the way the objects are put in (Pin in Cup, yellow and gray ends leading) are assumed (A24).
const loads = { pins: [], cups: 0, cool: 0, at: null, why: '' };
// The Match Loads still waiting, stood beside the red wall the way Figure RSC4-1 (p60) draws them: a row of Pins
// and a row of Cups in the red Alliance Station. They leave the row as they are loaded. Where exactly they stand
// is not dimensioned (the station's size is up to the event, p3054-3059), so the spot is by eye.
const loadRow = new THREE.Group(); field.group.add(loadRow);
function showLoads() {
  loadRow.clear();
  const x0 = -(FIELD.insideWallToWall / 2 + FIELD.wallThickness), n = matchLoads().cups, gap = 3.7;
  loads.pins.forEach((colors, i) => { const m = makePin(colors); m.position.set(x0 - 14, 0, (i - (loads.pins.length - 1) / 2) * gap); loadRow.add(m); });
  for (let i = 0; i < loads.cups; i++) { const m = makeCup('gray'); m.position.set(x0 - 18.5, 0, (i - (n - 1) / 2) * gap); loadRow.add(m); }
}
// The order the drive team loads them in is theirs to choose; here the yellow/yellow Pin of a Head-to-Head Match goes in last.
function resetLoads() { const m = matchLoads(); loads.pins = [...Array(m.redYellowPins).fill(['red', 'yellow']), ...Array(m.blueYellowPins ?? 0).fill(['blue', 'yellow']), ...Array(m.yellowYellowPins ?? 0).fill(['yellow', 'yellow'])]; loads.cups = m.cups; loads.cool = 0; loads.hand = 0; showLoads(); }
resetLoads();
const mouthLocal = new THREE.Vector3(ROBOT.intake.armFrontX.value, 0, 0);
// The person can only start putting the load in once the robot is under the Loader's tube: intake end within
// 3.5 in of the wall at the Loader (the tube stands 3.74 in out), facing it within about 40 degrees. It used to be
// 7 in, which let the 2 seconds start while the robot was still driving in.
const LOAD_REACH = 3.5, LOAD_FACING = 0.75;
// The Loader is solid, so it has to be up before the robot can get its intake under it. The drive team raises it
// as the robot comes in to load (SG11 a) - intake end within 13 in and pointing roughly at it - and holds it up
// until the robot has backed out from under it.
const LOAD_APPROACH = 13.0, LOAD_APPROACH_FACING = 0.3, LOAD_UNDER = 7.5;
function loaderInReach(reach = LOAD_REACH, facing = LOAD_FACING) {
  robot.group.updateMatrixWorld(true);
  const p = mouthLocal.clone().applyMatrix4(robot.group.matrixWorld), fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(robot.group.quaternion);
  for (const [id, ld] of Object.entries(field.loaders)) {
    if (!id.includes('red')) continue;
    const inward = new THREE.Vector3(-Math.sign(ld.position.x), 0, 0);
    if (Math.hypot(p.x - ld.position.x, p.z - ld.position.z) < reach && fwd.dot(inward) < -facing) return id;
  }
  return null;
}
// floor markers in front of the red Loaders: where to put the intake to be loaded
const loadMarks = Object.entries(field.loaders).filter(([id]) => id.includes('red')).map(([id, ld]) => {
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.4, 40), new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(ld.position.x - Math.sign(ld.position.x) * 4.2, 0.06, ld.position.z); scene.add(ring);
  return { id, ring };
});
// A person takes 2 seconds to put a Pin and Cup into the robot (the team's figure). The clock runs while the
// robot waits at the Loader with its intake on and room for the load; it starts again if the robot leaves.
const LOAD_SECONDS = 2.0;
const DROP_OK = 0.25;             // how far off the Goal's axis a route may let go and still call the drop exact (A47)
function stepLoader(dt) {
  const hand = loads.hand ?? 0;                  // seconds the person has had so far for this load
  loads.hand = 0;                                // every early return below means the wait starts over
  loads.cool -= dt; loads.why = '';
  const left = loads.cups + loads.pins.length;
  loads.at = loaderInReach();
  const coming = left > 0 ? loaderInReach(LOAD_APPROACH, LOAD_APPROACH_FACING) : null;
  const under = loads.lifting && loaderInReach(LOAD_UNDER, -2) === loads.lifting;      // -2: facing any way
  loads.lifting = coming || (under ? loads.lifting : null);
  for (const mk of loadMarks) { mk.ring.visible = left > 0 && field.group.visible; mk.ring.material.opacity = mk.id === loads.at ? 0.9 : 0.35; }
  if (!loads.at || !physics) return;
  if (!left) { loads.why = 'All Match Loads are used.'; return; }
  if (robot.state.clawDeg > 8 || robot.state.liftDeg > 150) { loads.why = 'Lower the claw and lift to load (<kbd>1</kbd>).'; return; }
  // SG6: the robot takes what it has room for - a Pin, a Cup, or both nested
  const h = held(), hasPin = h.some((c) => c.kind === 'pin'), hasCup = h.some((c) => c.kind === 'cup');
  const wantPin = loadMode.v !== 'cup' && !hasPin && loads.pins.length > 0, wantCup = loadMode.v !== 'pin' && !hasCup && loads.cups > 0;
  if (!wantPin && !wantCup) { loads.why = hasPin && hasCup ? 'Full: one Pin and one Cup is the limit (SG6). Score them first.' : 'Nothing to load with this "Match load" setting.'; return; }
  if (robot.state.intake <= 0) { loads.why = 'Hold <kbd>E</kbd> to load ' + (wantPin && wantCup ? 'a Pin and a Cup' : wantPin ? 'a Pin' : 'a Cup') + '.'; return; }
  // The drive team raises the Loader (SG11 a) and drops the load through it into the inside of the intake,
  // behind the front roller - the way this team loads - rather than into the front mouth.
  const ld = field.loaders[loads.at];
  loads.hand = hand + dt;
  const need = LOAD_SECONDS + (noise.on && auto.active ? noise.loadDelay : 0);
  if (loads.hand < need || ld.userData.raise < 0.99) { loads.why = `Loading: ${Math.min(loads.hand, need).toFixed(1)} of ${need.toFixed(1)} s. Keep the intake on.`; return; }
  loads.hand = 0;
  const at = robot.group.position.clone();
  const from = robot.group.worldToLocal(ld.localToWorld(ld.userData.drop.clone()));
  // the Pin is fed ahead of its Cup, so it reaches the claw first with the Cup nested behind it
  // it lands on the ramp (the red plate), as that lies now - bent up against the wall under the Loader
  const ramp = { ...robot.ramp, angle: physics.rampAngle(robot.ramp) };
  if (wantPin) { const colors = loads.pins.shift(); physics.feed(addObject(makePin(colors), 'pin', { colors }, at), 1, wantCup ? NEST : 0, from, ramp); }
  if (wantCup) { loads.cups--; physics.feed(addObject(makeCup('gray'), 'cup', { up: 'gray' }, at), 1, 0, from, ramp); }
  loads.cool = 0; loads.why = 'Loaded.'; showLoads();        // the Loader stays up until the robot backs away
}
// Loaders slide up while a load is being dropped through them and come back down afterwards
function stepLoaderSlides(dt) {
  for (const [id, ld] of Object.entries(field.loaders)) {
    const want = loads.lifting === id ? 1 : 0, r = ld.userData.raise;
    if (r !== want) ld.setRaise(r + THREE.MathUtils.clamp(want - r, -dt / 0.4, dt / 0.4));
  }
}
// ---------- run: 60 second Skills clock (RSC1: one-minute Matches) ----------
const run = { active: false, over: false, t: 60 };
function resetAll() {
  layoutObjects(fieldMode); physics?.rebuildObjects(objects);
  for (const [id, tg] of Object.entries(field.toggles)) { tg.userData.turning = null; tg.userData.unseated = false; tg.userData.seatKey = null; tg.setState(toggleStart[id]); }
  Object.assign(flip, { angle: 0, job: 0, driving: null }); robot.setFlipper(0);      // flippers parked upright
  stopRoute(); trailReset();
  Object.assign(pose, START); applyPose(); physics?.resetRobot(START.x, START.y, START.heading);
  odoReset(pose);                                                    // the odometry starts where the robot is put down
  stick.forward = stick.turn = 0; preset.goal = null; preset.nudge = 0; grab.primed = false; grab.t = 0; latch.fromScore = false; setRollers(0); setMech(0, 0); resetLoads(); arms.forEach((a) => { a.armed = true; });
  givePreload();
  run.active = false; run.over = false; run.t = 60; showRun();
  settings?.scoreReset();
}
function showRun() {
  const s = Math.ceil(run.t - 1e-6);
  $('timer').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  $('timer').classList.toggle('low', run.active && run.t <= 10);
  // the line along the bottom of the bar: how much of the 60 s has gone
  $('timebar').firstElementChild.style.width = (run.active || run.over ? Math.max(0, Math.min(1, 1 - run.t / 60)) * 100 : 0) + '%';
  $('timebar').classList.toggle('low', run.active && run.t <= 10);
  // Two ways to run, only one at a time: Free run (the clock runs and you drive) and Auto Skills (the route
  // file drives). The one that is running is lit and is the Stop button; the label under the timer names it.
  const free = run.active && !auto.active;
  if (run.active) run.last = auto.active ? 'Auto Skills' : 'Free run';
  $('run-state').textContent = auto.active ? 'Auto Skills' : free ? 'Free run' : run.over ? (run.last || 'run') + ' ended' : 'not running';
  $('btn-run').textContent = free ? '■ Stop' : 'Free run';
  $('btn-run').classList.toggle('on', free);
}
$('btn-run').addEventListener('click', () => {
  if (run.active && !auto.active) { run.active = false; run.over = true; }     // stop the free run
  else { resetAll(); run.active = true; }                                         // resetAll also stops a route that is playing
  showRun(); showRouteButtons(); refreshStatus();
});
$('btn-reset').addEventListener('click', resetAll);
// Settings > Field. Changing the field resets it, so a run in progress has to be stopped first.
function showFieldMode() {
  document.querySelectorAll('[data-field]').forEach((b) => b.classList.toggle('on', b.dataset.field === fieldMode));
  const sub = document.querySelector('#title span'); if (sub) sub.innerHTML = `<em>47874R BATMAN</em> · ${fieldMode === 'skills' ? 'Skills field' : 'Playing field (match layout)'}, 1:1`;
}
function setFieldMode(mode) {
  if (mode !== 'skills' && mode !== 'head-to-head') return false;
  if (mode === fieldMode) return true;
  if (auto.active) { say('Stop the run before changing the field.', 4); return false; }
  fieldMode = mode; showFieldMode(); resetAll();
  say(mode === 'skills' ? 'Skills field: the Goals start empty.' : 'Playing field: each neutral Goal starts with a yellow Pin, and the red Alliance has 10 Cups, 10 red/yellow Pins and 1 yellow Pin to load. The clock and score are still the Skills ones.', 8);
  showRun(); showRouteButtons(); refreshStatus();
  return true;
}
document.querySelectorAll('[data-field]').forEach((b) => b.addEventListener('click', () => setFieldMode(b.dataset.field)));
showFieldMode();

// Preload (SG5, RSC2 c): one red/yellow Pin touching the robot. It starts in the claw, yellow end through the aligner
// plate so that yellow is the visible half once Placed (ASSUMPTIONS.md A28).
function givePreload() {
  if (!physics) return;
  physics.hold(addObject(makePin(SKILLS_MATCH_LOADS.preload), 'pin', { colors: SKILLS_MATCH_LOADS.preload }, robot.group.position.clone()), 1);
}

// ---------- aiming aid ----------
// A ring under whatever the raised claw holds, drawn on the Goal or stack below it: green when letting go would
// drop it in (within the 0.48 in that the Pin tip has inside a 2.37 in Goal bore), amber when close.
const aimRing = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.3, 40), new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthTest: false }));
aimRing.rotation.x = -Math.PI / 2; aimRing.renderOrder = 10; aimRing.visible = false; scene.add(aimRing);
const aimLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]), new THREE.LineBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.7, depthTest: false }));
aimLine.renderOrder = 10; aimLine.visible = false; scene.add(aimLine);
const AIM_OK = (GOAL_DIMS.holeDiameter - PIN_DIMS.tipDiameter) / 2;
const PICK_POINT = new THREE.Vector3(ROBOT.claw.pivotX.value - ROBOT.claw.pinAxisFromPivot.value, 0, 0);   // where the claw's Pin axis comes down at 90 degrees
const PICK_OK = 1.1;                                   // the claw takes a Pin up to 1.4 in off its axis; green inside 1.1
function updateAim() {
  const show = robot.state.clawDeg > 45 && held().length > 0;
  aimRing.visible = aimLine.visible = false; aim.goal = null; aim.pick = false;
  robot.group.updateMatrixWorld(true);
  // standing pick-up: a ring on the nearest standing Pin behind the robot, green when the claw will come down on it
  if (!held().some((c) => c.kind === 'pin') && (grab.primed || robot.state.clawDeg > 80) && robot.state.liftDeg < LIFT_CLEAR + 60) {
    const p = PICK_POINT.clone().applyMatrix4(robot.group.matrixWorld);
    let best = null, bestD = 7;
    for (const o of objects) {
      if (o.carried || o.kind !== 'pin' || Math.abs(upOf(o)) < 0.8) continue;
      const q = o.mesh.position, d = Math.hypot(p.x - q.x, p.z - q.z);
      if (d < bestD && Math.max(q.y, q.y + upOf(o) * PIN_DIMS.height) < 12.5) { bestD = d; best = o; }
    }
    if (best) {
      const q = best.mesh.position, top = Math.max(q.y, q.y + upOf(best) * PIN_DIMS.height), colour = bestD <= PICK_OK ? 0x4ade80 : 0xf5c518;
      aimRing.material.color.set(colour); aimLine.material.color.set(colour);
      aimRing.position.set(q.x, top + 0.05, q.z); aimRing.visible = true;
      aim.pick = true; aim.ok = bestD <= PICK_OK; aim.off = bestD;
    }
    return;
  }
  if (!show) return;
  const p = robot.pinSeat().position.clone().applyMatrix4(robot.group.matrixWorld);
  let best = null, bestD = 5;
  for (const g of Object.values(field.goals)) { const d = Math.hypot(p.x - g.position.x, p.z - g.position.z); if (d < bestD) { bestD = d; best = g; } }
  if (!best) return;
  aim.goal = best;
  const top = stackTop(best).top;                    // the Goal, or the highest standing object on it
  const colour = bestD <= AIM_OK ? 0x4ade80 : 0xf5c518;
  aimRing.material.color.set(colour); aimLine.material.color.set(colour);
  aimRing.position.set(p.x, top + 0.05, p.z); aimRing.visible = true;
  aimLine.position.set(p.x, top, p.z); aimLine.scale.set(1, Math.max(0.01, p.y - top), 1); aimLine.visible = true;
  aim.ok = bestD <= AIM_OK; aim.off = bestD;
}
// Does what the claw holds fit on what is under it? A Goal or an open Cup takes a Pin; a Pin takes a Cup (SC2).
function fitNote() {
  const reach = physics?.heldReach();
  if (!reach?.bottom || !aim.goal) return '';
  const st = stackTop(aim.goal), needs = st.kind === 'pin' ? 'cup' : 'pin';
  if (reach.bottom === needs) return '';
  return needs === 'pin' ? '<b>Will not count here:</b> the lowest thing in the claw is a Cup, and ' + (st.kind === 'goal' ? 'an empty Goal' : 'a Cup') + ' takes a Pin.'
    : '<b>Will not count here:</b> the lowest thing in the claw is a Pin, and the top of this stack is a Pin. A Cup goes on next.';
}

// ---------- score ----------
const DOT = { red: '#d41f2e', blue: '#1b8fd6', yellow: '#f2df1b' };
let lastScore = null;
function refreshScore() {
  const s = scoreSkills({ field, objects, robot, robotAtToggle: (id) => toggleInReach() === id });
  lastScore = s;
  $('score').textContent = s.total;
  settings?.score(s.total);
  if ($('p-score').classList.contains('min')) return;
  $('score-table').innerHTML = s.lines.map((l) => `<tr><td>${l.label}</td><td>${l.count} × ${l.each} = ${l.count * l.each}</td></tr>`).join('')
    + `<tr class="total"><td>Total</td><td>${s.total}</td></tr>`
    + (s.tally.yellowUnowned ? `<tr><td colspan="2" class="note">${s.tally.yellowUnowned} yellow half(s) Placed but not Owned</td></tr>` : '')
    + (s.tally.colourWrongQuadrant ? `<tr><td colspan="2" class="note">${s.tally.colourWrongQuadrant} red/blue half(s) in the other colour's quadrant</td></tr>` : '');
  $('toggle-table').innerHTML = Object.entries(s.toggles).map(([q, t]) => `<tr><td><span class="dot" style="background:${DOT[t.colour]}"></span>${q.replace('-', ', ')}</td><td>${t.colour}${t.matches ? ' — yellow counts' : ''}</td></tr>`).join('');
  const used = s.goals.filter((g) => g.pins);
  $('goal-table').innerHTML = used.length ? used.map((g) => `<tr><td>${g.id}</td><td>${g.pins} Pin${g.pins > 1 ? 's' : ''}${g.cups ? ', ' + g.cups + ' Cup' + (g.cups > 1 ? 's' : '') : ''}</td></tr>`).join('') : '<tr><td colspan="2" class="note">Nothing Placed yet</td></tr>';
}
function refreshStatus() {
  const hl = held();
  const h = hl.map((c) => (c.kind === 'pin' ? `Pin (${c.colors.join('/')})` : `Cup (${c.up} up)`) + (c.state === 'held' ? '' : c.state === 'out' ? ', going out' : ', coming in'));
  const reach = physics?.heldReach();
  const parts = [];
  if (performance.now() < flash.until) parts.push(flash.text);
  else if (preset.goal && preset.stack) {
    const st = preset.stack, on = st.pins + st.cups ? `${st.pins} Pin${st.pins === 1 ? '' : 's'}, ${st.cups} Cup${st.cups === 1 ? '' : 's'} on it` : 'empty';
    parts.push(`Preset: <b>${GOAL[preset.goal].name}</b> (${on})${preset.nudge ? ', ' + (preset.nudge > 0 ? '+' : '') + preset.nudge + ' step' : ''}${preset.note}. <kbd>Space</kbd> scores.`);
  }
  parts.push(h.length ? 'Holding: ' + h.join(', then ') + (reach?.bottom ? ` — goes ${reach.bottom === 'pin' ? 'into a Goal or an open Cup' : 'onto a Placed Pin'}` : '') : 'Claw empty.');
  if (auto.active && route.steps[auto.i]) parts.unshift(`<b>Skills route</b>, step ${auto.i + 1} of ${route.steps.length}: <b>${route.steps[auto.i].text}</b>`);
  const tp = physics?.tip();
  if (tp?.over) parts.unshift('<b>The robot tipped over.</b> Use "Reset field and robot" to carry on.');
  else if (tp && (Math.abs(tp.pitch) > 2 || Math.abs(tp.roll) > 2)) parts.push('<b>Wheels off the tiles</b> (' + (Math.abs(tp.pitch) > Math.abs(tp.roll) ? (tp.pitch > 0 ? 'nose up ' : 'nose down ') + Math.abs(tp.pitch).toFixed(0) : 'leaning ' + Math.abs(tp.roll).toFixed(0)) + '°). Ease off with the lift up.');
  if (waiting) parts.push('Waiting for it to reach the claw before the lift and claw move.');
  if (stalled > 0) parts.push('<b>Lift or claw stopped</b>: the claw or what it holds is against a Goal or a wall. Drive clear first.');
  if (aim.pick) parts.push(aim.ok ? '<b>Over a standing Pin</b> — <kbd>2</kbd> picks it up' + (grab.primed ? '.' : ' (or hold <kbd>E</kbd>).') : 'Standing Pin ' + aim.off.toFixed(1) + ' in from the claw. Back up to it.');
  else if (aimRing.visible) { parts.push(aim.ok ? '<b>Lined up</b> — <kbd>Space</kbd> to score.' : 'Off target by ' + aim.off.toFixed(1) + ' in.'); const fit = fitNote(); if (fit) parts.push(fit); }
  if (loads.at) parts.push('<b>At a red Loader.</b> Left: ' + loads.pins.length + ' Pins, ' + loads.cups + ' Cups. ' + loads.why);
  else if (robot.state.intake > 0 && (robot.state.clawDeg >= 8 || robot.state.liftDeg > 150)) parts.push('Claw or lift is up, so the floor intake cannot feed it. <kbd>1</kbd> for the intake pose.');
  const ref = physics?.refused();
  if (ref && performance.now() - ref.t < 2500) parts.push('That Cup has a Pin in it and the robot already holds a Pin (one Pin and one Cup at a time, SG6).');
  $('status-line').innerHTML = parts.join(' &nbsp;·&nbsp; ') || 'Ready.';
}

// ---------- physics (loaded separately so the model still renders if the engine cannot be fetched) ----------
$('btn-physics').addEventListener('click', (e) => { if (physics) { physics.enabled = !physics.enabled; e.target.classList.toggle('on', physics.enabled); } });
$('btn-tip').addEventListener('click', (e) => { if (physics) { physics.tipping = !physics.tipping; e.target.classList.toggle('on', physics.tipping); } });
import('./physics.js').then(async (mod) => {
  physics = await mod.createPhysics({ field, objects, robot, pose });
  physics.resetRobot(START.x, START.y, START.heading);
  odoReset(pose);                 // the odometry line used to read "off by 70 in" until the first reset
  givePreload();
  statusEl.textContent = '';
}).catch((err) => {
  console.warn('Physics engine not available:', err);
  $('btn-physics').classList.remove('on'); $('btn-physics').textContent = 'Physics (offline)';
  statusEl.textContent = '';
});

// ---------- Skills route file (shared with the robot program in robot-copy) ----------
// Read and checked here; running it in the simulator is the next piece of work (PROGRESS.md).
const route = { steps: [], errors: [] };
const auto = { active: false, i: -1, st: null, v: 0, w: 0, intake: 0, rollers: 0, hold: 0, log: [], drops: [], result: null };   // the route executor's state
// Which route the Route menu shows and Auto Skills plays: one of ROUTES (route.js), remembered between visits.
// When the robot code moves to another route (ROUTES[0] changes), the page opens on the new one once, whatever
// was remembered, because what was remembered may have been picked as "the robot code".
const keptPick = (() => {
  try {
    if (localStorage.getItem('route:code') !== ROUTES[0].id) { localStorage.setItem('route:code', ROUTES[0].id); localStorage.removeItem('route:pick'); }
    return localStorage.getItem('route:pick');
  } catch { return null; }
})();
let routePick = ROUTES.find((r) => r.id === keptPick) ?? ROUTES[0];
// {remember: false} is for test runs in another tab, so they do not change what this browser opens with next time.
function pickRoute(id, { remember = true } = {}) {
  const r = ROUTES.find((x) => x.id === String(id));
  if (!r) return false;
  if (auto.active) { say('Stop the run before changing the route.', 4); return false; }
  routePick = r; if (remember) try { localStorage.setItem('route:pick', r.id); } catch { /* private window */ }
  showRoutePicks();
  return readRoute().then(() => { editor?.picked(); });        // in Edit mode the editor takes a working copy of it
}
function showRoutePicks() {
  const box = $('route-picks'); box.innerHTML = '';
  $('rail-route').textContent = routePick.label.replace(/\s*\(.*\)\s*$/, '');      // the side menu names the route that is lit
  for (const r of ROUTES) {
    const b = document.createElement('button');
    b.textContent = r.label; b.title = `${r.about} File: ${r.file}`; b.classList.toggle('on', r === routePick);
    b.addEventListener('click', (e) => { e.currentTarget.blur(); if (editor && !editor.mayDiscard('pick:' + r.id, 'open ' + r.label)) return; pickRoute(r.id); });
    box.append(b);
  }
  // last in the list, in Watch and in Edit: a route of your own, built in the editor (route-editor.js, startNew)
  const fresh = document.createElement('button');
  fresh.textContent = '+ New route'; fresh.className = 'new'; fresh.title = 'Build a route of your own: opens the editor with a new route that has only its start, ready for points and ready-made moves';
  fresh.addEventListener('click', (e) => { e.currentTarget.blur(); editor?.startNew(); });
  box.append(fresh);
}
// With `text`, try out a route without touching the file (console: sim.readRoute(text)); without, read the file.
async function readRoute(text) {
  try {
    Object.assign(route, typeof text === 'string' ? parseRoute(text) : await loadRoute(routePick.url));
    const bad = new Set(route.errors.map((e) => e.line));
    $('route-list').innerHTML = route.steps.map((s) => `<li class="${bad.has(s.line) ? 'bad' : ''}">${s.text}</li>`).join('');
    $('route-note').textContent = route.errors.length ? route.errors.map((e) => e.message).join('; ')
      : `${routePick.label}: ${route.steps.length} steps read from ${routePick.file}. ${routePick.about}`;
  } catch (err) { route.steps = []; route.errors = [{ line: 0, message: String(err.message || err) }]; $('route-list').innerHTML = ''; $('route-note').textContent = 'Route file not read: ' + (err.message || err); }
}
$('btn-route-reload').addEventListener('click', (e) => { readRoute(); e.currentTarget.blur(); });   // no argument: the click event must not be taken for route text
showRoutePicks();
readRoute();

// ---------- route executor ----------
// Drives the steps of the shared route file the way the robot program does: each step forwards to the same
// action. Moves use LemLib's lateral and angular gains from the reference main.cpp:295-298 (kP 10 / kD 3 and
// kP 3 / kD 20, per 10 ms loop) and the exits the robot code asks for (0.3 in, 1 degree, 0.5 in, 10 s).
// Not reproduced: LemLib's curved approach to a point.
// A turn then finishes on the inertial sensor, as lemlib_turn_to_heading does in robot-copy drivetrain.cpp:
// brakes on until the robot turns slower than restRate (degrees a second); if it rests outside turnExitDeg it
// turns toward the target at motor command `nudge` until it is inside half of it; `finish` seconds at most.
const LEM = { linP: 10, linD: 3, angP: 3, angD: 20, loop: 0.010, driveExit: 0.3, turnExitDeg: 1, restRate: 20, nudge: 20, finish: 0.3, pointExit: 0.5, timeout: 10 };
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp127 = (v) => THREE.MathUtils.clamp(v, -127, 127);
function motors(lin, ang) {          // motor units, -127..127; ang > 0 turns counter-clockwise
  let left = lin - ang, right = lin + ang;
  const m = Math.max(Math.abs(left), Math.abs(right)); if (m > 127) { left *= 127 / m; right *= 127 / m; }
  const vl = left / 127 * topSpeed, vr = right / 127 * topSpeed;
  auto.v = (vl + vr) / 2; auto.w = (vr - vl) / D.trackWidth.value;
}
// LemLib's two exit conditions (the last four numbers of each ControllerSettings in main.cpp:295-298): a move ends
// once the error has stayed inside 1 (inch or degree) for 50 ms, or inside 3 for 200 ms.
// ---------- what the robot believes (for testing a route against the errors a real robot makes) ----------
// A route is driven from `odo`, the pose the robot program believes, which follows the true pose step by step.
// A `setpose` step overwrites it, as the program's reset_pose does. With `sim.noise.on` it also goes wrong the
// way a real robot's does:
//   dx, dy (in), dh (rad)  the robot is really set down this far off the pose in the route's `start` line
//   scale                  the tracking wheel reads this fraction long (0.01 = 1 %) on every inch driven
//   gyro                   the inertial sensor reads this fraction long on every degree turned
//   loadDelay (s)          each match load takes this much longer than LOAD_SECONDS to arrive
// All zero and off, nothing changes. Used by the Skills tests recorded in SKILLS_REPORT.md.
const SEAT_BEHIND = 8.45;      // where the goal aligner holds a Goal's axis, behind the robot's centre (A46)
const noise = { on: false, dx: 0, dy: 0, dh: 0, scale: 0, gyro: 0, loadDelay: 0, range: 0, rangeBias: 0, slip: 0 };
// ---------- distance sensors ----------
// The robot has four distance sensors, one on each side. Where they sit is assumed (A60).
// A `wall SIDE [LIMIT]` step in the route reads one of them while the robot stands still and corrects the
// position the program believes in, along the direction of that wall only:
//   - from the believed position and heading, work out which wall the sensor's line of sight meets and how far
//     away it should be;
//   - if the line of sight is more than 20 degrees off square to that wall, do nothing;
//   - the difference between that and the reading is how far off the believed position is. If it is more than
//     LIMIT inches (3 unless given), something is in the way - a Goal, a Loader, a Pin - and the reading is
//     ignored. Otherwise the believed x or y is moved by it. The heading is never changed: one sensor on a
//     side cannot measure it.
// The sensor itself (V5 Distance Sensor) reads 20 mm to 2000 mm, about +/-15 mm close up and 5 % further away.
// In the error tests every reading is off by noise.range (a fraction) and noise.rangeBias (inches).
const SENSORS = Object.fromEntries(ROBOT.extras.distanceSensors.value.map((s) => [s.side, s]));
const SENSOR_DIR = { front: [1, 0], back: [-1, 0], left: [0, 1], right: [0, -1] };      // [ahead, to the left]
const [RANGE_MIN, RANGE_MAX] = ROBOT.extras.distanceSensorRange.value, SQUARE_ENOUGH = Math.cos(20 * Math.PI / 180);
// What the sensor on that side reads now, in inches; null when nothing is in range.
function readDistance(side) {
  const s = SENSORS[side], dir = SENSOR_DIR[side]; if (!s || !physics) return null;
  robot.group.updateMatrixWorld(true);
  const from = new THREE.Vector3(s.x, s.height, -s.left).applyMatrix4(robot.group.matrixWorld);
  const along = new THREE.Vector3(dir[0], 0, -dir[1]).transformDirection(robot.group.matrixWorld);
  let r = physics.ray(from, along, RANGE_MAX + 10);
  if (r === null) return null;
  if (noise.on) r = r * (1 + noise.range) + noise.rangeBias;
  return r >= RANGE_MIN && r <= RANGE_MAX ? r : null;
}
// The correction a reading gives, from the believed pose B. Walls are at `lo` and `hi` on both axes.
function wallFix(B, side, reading, limit, lo, hi) {
  const s = SENSORS[side], dir = SENSOR_DIR[side], c = Math.cos(B.heading), sn = Math.sin(B.heading);
  const sx = B.x + c * s.x - sn * s.left, sy = B.y + sn * s.x + c * s.left;            // the sensor
  const rx = c * dir[0] - sn * dir[1], ry = sn * dir[0] + c * dir[1];                    // its line of sight
  let axis, expected;
  if (rx > SQUARE_ENOUGH) { axis = 'x'; expected = (hi - sx) / rx; } else if (rx < -SQUARE_ENOUGH) { axis = 'x'; expected = (lo - sx) / rx; }
  else if (ry > SQUARE_ENOUGH) { axis = 'y'; expected = (hi - sy) / ry; } else if (ry < -SQUARE_ENOUGH) { axis = 'y'; expected = (lo - sy) / ry; }
  else return { used: false, why: 'the sensor is not facing a wall squarely' };
  const move = (expected - reading) * (axis === 'x' ? rx : ry);
  if (Math.abs(move) > limit) return { used: false, why: `it reads ${reading.toFixed(1)} in where ${expected.toFixed(1)} in was expected, so something is in the way`, axis, move, reading, expected };
  return { used: true, axis, move, reading, expected };
}
const odo = { x: 0, y: 0, heading: 0, px: 0, py: 0, ph: 0 };
const bel = () => (auto.active ? odo : pose);
function odoReset(p) { const e = spinAhead(); Object.assign(odo, { x: p.x, y: p.y, heading: p.heading, px: pose.x + e * Math.cos(pose.heading), py: pose.y + e * Math.sin(pose.heading), ph: pose.heading, blind: 0 }); }
// The robot's odometry, as it is built (reference main.cpp:173-182, 300-302): ONE tracking wheel, which rolls
// fore and aft on the robot's centre line, and the inertial sensor. LemLib has no sideways wheel to read, so it
// takes every movement as being along the way the robot faces. So:
//   - how far forward or back: what the tracking wheel rolled (times 1 + noise.scale in the error tests);
//   - which way it faces: the inertial sensor (times 1 + noise.gyro);
//   - sideways: NOT SEEN. If the robot is pushed or slides sideways - against a Goal, a wall, a Toggle, or by
//     crabbing as it drives - the program does not know, and where it believes it is drifts off by that much.
// Until v0.53 this took the robot's whole movement, sideways included, which a robot with a sideways tracking
// wheel could do and this one cannot. odo.blind adds up the sideways movement that went unseen in the run.
// One more thing follows from "sideways is not seen": when the robot turns on the spot, the point that stays
// still is the one the odometry is really tracking, because the wheel reads nothing there. In the simulator
// the robot turns about its centre of mass, 0.64 in ahead of the middle of the drive base (physics.spinAhead),
// so the sums below are done for that point and carried back to the middle of the drive base, which is what
// the route's coordinates mean. (Done for the middle itself, every 90 degree turn looked like an inch of
// unseen sideways movement, which it is not.)
const spinAhead = () => physics?.spinAhead ?? 0;
function odoStep() {
  const e = spinAhead(), cx = pose.x + e * Math.cos(pose.heading), cy = pose.y + e * Math.sin(pose.heading);
  const dxw = cx - odo.px, dyw = cy - odo.py, dh = wrapPi(pose.heading - odo.ph);
  const mid = odo.ph + dh / 2;                                         // the way it really faced, half-way through
  const rolled = dxw * Math.cos(mid) + dyw * Math.sin(mid), slid = -dxw * Math.sin(mid) + dyw * Math.cos(mid);
  const turned = dh * (1 + noise.gyro), facing = odo.heading + turned / 2, k = 1 + noise.scale;
  const bx = odo.x + e * Math.cos(odo.heading) + rolled * k * Math.cos(facing), by = odo.y + e * Math.sin(odo.heading) + rolled * k * Math.sin(facing);
  odo.px = cx; odo.py = cy; odo.ph = pose.heading; odo.blind = (odo.blind ?? 0) + Math.abs(slid);
  odo.heading = wrapPi(odo.heading + turned);
  odo.x = bx - e * Math.cos(odo.heading); odo.y = by - e * Math.sin(odo.heading);
}
const settled = (st, err, dt) => { const e = Math.abs(err); st.sm = e < 1 ? (st.sm ?? 0) + dt : 0; st.lg = e < 3 ? (st.lg ?? 0) + dt : 0; return st.sm > 0.05 || st.lg > 0.2; };
const pd = (st, key, err, kP, kD, dt) => { const d = st[key] === undefined ? 0 : (err - st[key]) * (LEM.loop / dt); st[key] = err; return kP * err + kD * d; };
function beginStep(step) {
  const a = step.args, n = a.map(Number), st = { t: 0 };
  switch (step.command) {
    case 'start': {
      const p = routeToField(n[0], n[1], n[2]), real = noise.on ? { x: p.x + noise.dx, y: p.y + noise.dy, heading: p.heading + noise.dh } : p;
      physics.resetRobot(real.x, real.y, real.heading); Object.assign(pose, real); applyPose(); odoReset(p); st.done = true; break;
    }
    case 'drive': { const B = bel(); st.h = B.heading; st.tx = B.x + n[0] * Math.cos(B.heading); st.ty = B.y + n[0] * Math.sin(B.heading);
      // for MS: the move's own time limit (a move meant to end against something), instead of LemLib's 10 s
      const f = a.indexOf('for'); st.limit = f >= 0 ? Number(a[f + 1]) / 1000 : LEM.timeout; st.max = a[1] && a[1] !== 'for' ? n[1] : 127; break; }
    // onto MAX_IN [SPEED] [for MS]: reverse straight at a set motor command until something stops the robot - a
    // Goal in the aligner - as back_until_stopped does in robot-copy drivetrain.cpp. Stopped = less than 0.04 in
    // of travel in 80 ms, looked for from 150 ms on.
    case 'onto': { const B = bel(); st.h = B.heading; st.x0 = B.x; st.y0 = B.y; st.far = n[0]; st.hist = [];
      const f = a.indexOf('for'); st.limit = f >= 0 ? Number(a[f + 1]) / 1000 : 1.5; st.max = a[1] && a[1] !== 'for' ? n[1] : 45; break; }
    // turn HEADING [left|right] [SPEED] [for MS]: left / right force the way round (LemLib's `direction`), else
    // the short way; SPEED is the most motor command the turn may use (127 unless given)
    case 'turn': { st.dir = a[1] === 'left' ? 1 : a[1] === 'right' ? -1 : 0; const f = a.indexOf('for'), s = a[st.dir ? 2 : 1];
      st.max = s !== undefined && s !== 'for' ? Number(s) : 127;
      st.h = routeToField(0, 0, n[0]).heading; st.limit = f >= 0 ? Number(a[f + 1]) / 1000 : LEM.timeout; break; }
    // setpose X Y [HEADING]: the program is told where it is - used once the robot has backed onto a Goal and
    // the aligner has put it in a known place. Only what the robot believes changes; the robot does not move.
    // seat GX GY [BEHIND]: the robot has backed onto the Goal at GX GY and the aligner holds that Goal's axis
    // BEHIND inches (8.45) behind the robot's centre. The aligner does not square the robot to the Goal (it
    // sits anywhere within about 4 degrees), so the position is worked out from the heading the robot believes.
    case 'seat': {
      const g = routeToField(n[0], n[1], 0), d = a.length > 2 ? n[2] : SEAT_BEHIND;
      const x = g.x + d * Math.cos(odo.heading), y = g.y + d * Math.sin(odo.heading);
      auto.resets.push(Math.hypot(odo.x - x, odo.y - y)); odo.x = x; odo.y = y;
      st.done = true; break;
    }
    // square HEADING: both flipper bumpers are against a Toggle, which squares the robot to that wall, so the
    // program is told which way it faces. Measured here: set down 2 degrees turned, the robot is within 0.1
    // degree of square after the second ram (4 degrees turned: 2.2 left).
    case 'square': { const h = routeToField(0, 0, n[0]).heading; auto.squares.push(wrapPi(odo.heading - h) * 180 / Math.PI); odo.heading = h; st.done = true; break; }
    // wall SIDE [LIMIT]: correct the believed position from the distance sensor on that side (see above).
    case 'wall': {
      const logOnly = a[a.length - 1] === 'log';     // work it out and record it, but leave the position alone
      const reading = readDistance(a[0]), limit = a.length > 1 && a[1] !== 'log' ? n[1] : 3, off = () => Math.hypot(odo.x - pose.x, odo.y - pose.y);
      const r = reading === null ? { used: false, why: 'the sensor sees nothing in range' } : wallFix(odo, a[0], reading, limit, 0, FIELD.insideWallToWall);
      const before = off();
      if (r.used && !logOnly) { if (r.axis === 'x') odo.x += r.move; else odo.y += r.move; } else if (!r.used && !logOnly) st.note = `wall ${a[0]} not used: ${r.why}`;
      auto.walls.push({ side: a[0], used: r.used && !logOnly, logOnly, move: r.move ?? null, reading, before, after: off() });
      st.done = true; break;
    }
    case 'setpose': {
      const p = routeToField(n[0], n[1], a.length > 2 ? n[2] : 0);
      st.note2 = `believed ${Math.hypot(odo.x - p.x, odo.y - p.y).toFixed(2)} in off`; auto.resets.push(Math.hypot(odo.x - p.x, odo.y - p.y));
      odo.x = p.x; odo.y = p.y; if (a.length > 2) odo.heading = p.heading;
      st.done = true; break;
    }
    // goto X Y [back] [SPEED] [within IN]. `within` makes it a point to pass through: the move ends as soon as
    // the robot is that close, still moving, so the next move follows on in one sweep (LemLib's earlyExitRange).
    case 'goto': {
      const p = routeToField(n[0], n[1], 0); st.tx = p.x; st.ty = p.y;
      const rest = a.slice(2); st.back = rest[0] === 'back'; if (st.back) rest.shift();
      const f = rest.indexOf('for'); st.limit = f >= 0 ? Number(rest[f + 1]) / 1000 : LEM.timeout; if (f >= 0) rest.splice(f, 2);
      const w = rest.indexOf('within'); st.exit = w >= 0 ? Number(rest[w + 1]) : LEM.pointExit; if (w >= 0) rest.splice(w, 2);
      st.max = rest[0] ? Number(rest[0]) : 127;
      break;
    }
    case 'wait': st.until = n[0] / 1000; break;
    // deadline SECONDS ... resume: a stretch of the route that is only worth starting if there is time left for
    // it and for what must come after it. If more than SECONDS of the run have gone by when the robot gets to
    // `deadline`, it skips straight to the step after the next `resume`. Otherwise it carries on as written.
    case 'deadline': {
      const gone = 60 - run.t, late = gone > n[0];
      auto.gates.push({ gone, limit: n[0], skipped: late });
      if (late) { const j = route.steps.findIndex((s, k) => k > auto.i && s.command === 'resume'); if (j > 0) { st.note = `skipped to step ${j + 2}: ${gone.toFixed(1)} s gone, the limit was ${n[0]}`; auto.i = j; } }
      st.done = true; break;
    }
    case 'resume': st.done = true; break;
    // wait_load MAX [MIN]: stand at the Loader until the load is inside the intake - off the ramp, with the rollers
    // on it - but for no less than MIN ms and no more than MAX ms. On the robot that is the intake motor working
    // harder as the load goes through (robot-copy autonomous/load_wait.cpp); here it is the load's own position.
    case 'wait_load': st.max = n[0] / 1000; st.min = a.length > 1 ? n[1] / 1000 : 0; st.seen = 0; break;
    case 'intake': auto.intake = a[0] === 'in' ? 1 : a[0] === 'out' ? -1 : 0; st.done = true; break;
    // intake.toggle(): the reference `toggle` routine calls it in start / stop pairs (main.cpp:369-374 comments),
    // two pairs in all, and two faces is what brings a Quadrant's own colour inside from the starting position.
    // So each call is taken as half a face. How far the real Toggle turns per call is not in any file (A42).
    // toggle [QUARTERS]: that many quarter-turns of the flippers in one move (1 unless given)
    case 'toggle': { const q = a.length ? n[0] : 1; st.until = FLIP.quarter * q + 0.05; flip.job += q * Math.PI / 2; if (!flipperReach()) st.note = 'no Toggle in reach of the flippers'; break; }
    case 'rollers':
      if (a[0] === 'hold') { auto.hold = n[1]; st.done = true; }
      else if (a[0] === 'release') { auto.hold = 0; auto.rollers = 0; st.done = true; }
      else if (a[0] === 'out_for') { auto.hold = 0; auto.rollers = -1; st.until = n[2] / 1000; st.stopRollers = true; }
      else { auto.rollers = a[0] === 'in' ? 1 : a[0] === 'out' ? -1 : 0; st.done = true; }
      // A drop: rollers out with the claw raised and something in it. In Skills each one has to go exactly onto
      // the Goal or the stack, so how far off the Goal's axis the claw is gets recorded, and
      // anything over DROP_OK is reported as a step that did not go as written.
      if ((a[0] === 'out' || a[0] === 'out_for') && robot.state.clawDeg > 45 && held().some((c) => c.state === 'held')) {
        updateAim();
        const off = aim.goal && !aim.pick ? aim.off : Infinity;
        auto.drops.push(off);
        if (!(off <= DROP_OK)) st.note = off === Infinity ? 'let go with no Goal under the claw' : 'let go ' + off.toFixed(2) + ' in off the Goal\'s axis';
      }
      break;
    // pickup stand: one press of the standing-pin macro the driver has on Y (controls.cpp, run_pickup_stand).
    // The route presses it twice: the first raises the claw to its engagement angle and starts the gentle
    // intake, the second drops the claw onto the standing Pin, runs the rollers in and brings the claw back to
    // 90 degrees. Like the robot's macro it moves only the claw - the lift stays where the route put it (at
    // clearance), and the route lowers it once the Pin is in the claw.
    case 'pickup': {
      preset.goal = null; afterScore();
      if (!grab.primed || robot.state.clawDeg < 100) {
        grab.primed = true;
        st.claw = auto.clawGoal = target.claw = ROBOT.claw.angles.value.fullUp;
        auto.rollers = 20 / 127;         // persistent intake 20 while reversing over the Pin (controls.cpp:115)
      } else {
        grab.primed = false;
        st.claw = auto.clawGoal = target.claw = ROBOT.claw.angles.value.up;
        auto.rollers = 1;                // intake 127 as the claw comes down onto the Pin (controls.cpp:88)
      }
      break;
    }
    // the reference routines ask for 118 degrees; the claw's own fully-up angle is 117.5 (controls.cpp:34), so stop there
    // `nowait` starts the move and goes straight on to the next step, so the lift or claw moves while the robot
    // drives; `lift wait` / `claw wait` then holds the route until the last such move has got there.
    case 'claw':
      if (a[0] === 'wait') { st.claw = auto.clawGoal ?? robot.state.clawDeg; break; }
      if (a[0] === 'up') { auto.clawGoal = target.claw = ROBOT.claw.angles.value.up; st.done = true; break; }
      st.claw = auto.clawGoal = Math.min(n[0], ROBOT.claw.angles.value.fullUp); target.claw = st.claw;
      if (a[1] === 'nowait') st.done = true;
      break;
    case 'lift':
      if (a[0] === 'wait') { st.lift = auto.liftGoal ?? robot.state.liftDeg; break; }
      st.lift = auto.liftGoal = n[0]; target.lift = n[0];
      if (a[1] === 'nowait') st.done = true;
      break;
    // an instruction to the drive team, not to the robot: what goes into the Loader from here on
    case 'load': document.querySelector(`[data-load="${a[0]}"]`)?.click(); st.done = true; break;
    default: st.done = true; st.note = 'not a route command';
  }
  return st;
}
// one tick of the current step; true when it has finished
function runStep(step, st, dt) {
  const deg = 180 / Math.PI, pose = bel();        // the moves steer by what the robot believes
  switch (step.command) {
    case 'drive': {
      const rem = (st.tx - pose.x) * Math.cos(st.h) + (st.ty - pose.y) * Math.sin(st.h);
      if (Math.abs(rem) < LEM.driveExit || settled(st, rem, dt) || st.t > st.limit) { if (st.t > LEM.timeout) st.note = 'timed out ' + rem.toFixed(1) + ' in short'; motors(0, 0); return true; }
      motors(THREE.MathUtils.clamp(pd(st, 'pe', rem, LEM.linP, LEM.linD, dt), -st.max, st.max), clamp127(pd(st, 'ae', wrapPi(st.h - pose.heading) * deg, LEM.angP, LEM.angD, dt)));
      return false;
    }
    case 'onto': {
      const gone = Math.hypot(pose.x - st.x0, pose.y - st.y0);
      st.hist.push([st.t, gone]); while (st.hist.length > 1 && st.t - st.hist[1][0] >= 0.08) st.hist.shift();
      const stopped = st.t >= 0.15 && st.t - st.hist[0][0] >= 0.08 && Math.abs(gone - st.hist[0][1]) < 0.04;   // a bounce back off the Goal is not standing still
      if (stopped || gone >= st.far || st.t > st.limit) { if (!stopped) st.note = 'nothing stopped the robot in ' + gone.toFixed(1) + ' in'; motors(0, 0); return true; }
      motors(-st.max, THREE.MathUtils.clamp(2 * wrapPi(st.h - pose.heading) * deg, -15, 15));
      return false;
    }
    case 'turn': {
      // A forced way round holds, as in LemLib, until the short-way error changes sign: then it is the short way
      let raw = wrapPi(st.h - pose.heading);
      if (st.dir && !st.near) { if (st.praw !== undefined && Math.sign(raw) !== Math.sign(st.praw)) st.near = true; st.praw = raw; }
      if (st.dir && !st.near) { if (st.dir > 0 && raw < 0) raw += 2 * Math.PI; else if (st.dir < 0 && raw > 0) raw -= 2 * Math.PI; }
      const err = raw * deg;
      const rate = st.ph === undefined ? 0 : wrapPi(pose.heading - st.ph) * deg / dt; st.ph = pose.heading;   // degrees a second
      const end = () => { motors(0, 0); auto.turns.push(Math.abs(err)); return true; };
      if (st.t > st.limit) { st.note = (st.t > LEM.timeout ? 'timed out ' : 'gave up ') + err.toFixed(0) + ' degrees short'; return end(); }
      if (!st.fin) {                                                      // LemLib's turn
        if (!(Math.abs(err) < LEM.turnExitDeg || settled(st, err, dt))) { motors(0, THREE.MathUtils.clamp(pd(st, 'ae', err, LEM.angP, LEM.angD, dt), -st.max, st.max)); return false; }
        st.fin = { t: 0, nudge: 0 }; motors(0, 0); return false;
      }
      const f = st.fin, inside = Math.abs(err) <= LEM.turnExitDeg, rest = Math.abs(rate) <= LEM.restRate;   // finishing on the sensor
      f.t += dt;
      if (f.nudge && (Math.abs(err) <= LEM.turnExitDeg / 2 || err * f.nudge <= 0)) f.nudge = 0;
      if (!f.nudge && rest) { if (inside) return end(); f.nudge = Math.sign(err); }
      if (f.t >= LEM.finish) { if (!inside) st.note = 'turn ended ' + Math.abs(err).toFixed(1) + ' degrees off'; return end(); }
      motors(0, f.nudge * LEM.nudge);
      return false;
    }
    case 'goto': {
      const dx = st.tx - pose.x, dy = st.ty - pose.y, dist = Math.hypot(dx, dy);
      if (dist < st.exit || settled(st, dist, dt) || st.t > st.limit) { if (st.t > LEM.timeout) st.note = 'timed out ' + dist.toFixed(1) + ' in short'; else if (st.t > st.limit) st.note = 'gave up ' + dist.toFixed(1) + ' in short'; motors(0, 0); return true; }
      const e = wrapPi(Math.atan2(dy, dx) + (st.back ? Math.PI : 0) - pose.heading);
      motors(THREE.MathUtils.clamp(LEM.linP * dist * Math.cos(e), -st.max, st.max) * (st.back ? -1 : 1), dist > 4 ? clamp127(pd(st, 'ae', e * deg, LEM.angP, LEM.angD, dt)) : 0);
      return false;
    }
    case 'claw': return Math.abs(robot.state.clawDeg - st.claw) < 0.3 || (target.claw === null && step.args[0] !== 'wait') || ((stalled > 0 || st.t > 5) && st.t > 1 && ((st.note = 'claw stopped at ' + robot.state.clawDeg.toFixed(0) + ' degrees'), true));
    case 'pickup': return Math.abs(robot.state.clawDeg - st.claw) < 0.3 || ((stalled > 0 || st.t > 5) && st.t > 1 && ((st.note = 'pickup stand stopped at ' + robot.state.clawDeg.toFixed(0) + ' degrees'), true));
    case 'lift': return Math.abs(robot.state.liftDeg - st.lift) < 2 || ((stalled > 0 || st.t > 10) && st.t > 0.5 && ((st.note = 'lift stopped at ' + robot.state.liftDeg.toFixed(0)), true));
    case 'wait_load': {
      const inside = physics.carried().some((c) => c.state === 'held' || c.state === 'grab' || (c.state === 'transit' && !c.loose));
      st.seen = inside ? st.seen + dt : 0;                       // the motor has to work hard for 80 ms to count
      if (st.seen >= 0.08 && st.t >= st.min) { auto.loadWaits.push(st.t); return true; }
      if (st.t >= st.max) { st.note = 'no load came into the intake in ' + st.max.toFixed(1) + ' s'; auto.loadWaits.push(st.t); return true; }
      return false;
    }
    default: if (st.t >= st.until) { if (st.stopRollers) auto.rollers = 0; return true; } return false;
  }
}
function showRouteStep() {
  document.querySelectorAll('#route-list li').forEach((li, k) => li.classList.toggle('now', auto.active && k === auto.i));
  if (auto.active) document.querySelector('#route-list li.now')?.scrollIntoView({ block: 'nearest' });
  editor?.showStep();
}
function stepRoute(dt) {
  odoStep();                                                         // all the time, also while driving by hand
  if (!auto.active || !physics) return;
  if (run.over) { stopRoute(); return; }
  for (let guard = 0; auto.active && guard < 30; guard++) {          // steps that take no time chain within one tick
    if (!auto.st) {
      auto.i++;
      if (auto.i >= route.steps.length) { finishRoute(); return; }
      auto.st = beginStep(route.steps[auto.i]); showRouteStep();
    }
    const st = auto.st, step = route.steps[auto.i];
    if (guard === 0) st.t += dt;
    if (!(st.done || runStep(step, st, dt))) return;
    if (st.note) auto.log.push(`step ${auto.i + 1} (${step.text}): ${st.note}`);
    auto.st = null;
  }
}
function startRoute() {
  if (!physics) { say('The physics is still loading. Press Auto Skills again in a moment.', 4); return false; }
  if (!route.steps.length) return false;
  if (route.errors.length) { say('The route file has mistakes: ' + route.errors[0].message, 6); return false; }
  if (fieldMode !== 'skills') { fieldMode = 'skills'; showFieldMode(); say('A Skills route plays on the Skills field, so the field was switched back to it.', 6); }
  resetAll();
  document.querySelector('[data-load="both"]')?.click();
  Object.assign(auto, { active: true, i: -1, st: null, v: 0, w: 0, intake: 0, rollers: 0, hold: 0, log: [], drops: [], turns: [], resets: [], squares: [], walls: [], loadWaits: [], gates: [], result: null, liftGoal: null, clawGoal: null });
  run.active = true; showRun(); showRouteButtons();
  return true;
}
function showRouteButtons() {
  for (const [id, idle, stop] of [['btn-route-run', 'Run the route', '■ Stop the route'], ['btn-route-hud', 'Auto Skills', '■ Stop'], ['edit-play', 'Play', '■ Stop']]) { const b = $(id); if (!b) continue; b.textContent = auto.active ? stop : idle; b.classList.toggle('on', auto.active); }
}
function stopRoute() {
  const was = auto.active, at = auto.i;
  Object.assign(auto, { active: false, st: null, v: 0, w: 0, intake: 0, rollers: 0, hold: 0 }); ff.to = null; showRouteStep(); showRouteButtons();
  if (was) editor?.stopped(at);                 // Edit mode: the step the run had reached becomes the selected one
}
// "Play from step" in Edit mode: the run is stepped as fast as the computer allows until it reaches this step,
// then carries on at real speed. Every step is still simulated, so the robot arrives the way it really would.
// It runs in its own loop, in bursts of 30 ms with a breath between them so the picture keeps up, and not from
// the screen's frames: those come too slowly to skip ahead with when the window is small or in the background.
const ff = { to: null };
function skipAhead() {
  if (ff.to === null) return;
  const t0 = performance.now();
  while (auto.active && auto.i < ff.to && performance.now() - t0 < 30) tick(SIM_STEP);
  if (!auto.active || auto.i >= ff.to) { ff.to = null; return; }
  setTimeout(skipAhead, 0);
}
// The path the robot has taken during a route run, drawn on the tiles. It stays until the next reset.
const trail = { pts: [], t: 0, line: new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf5c518, transparent: true, opacity: 0.95, depthTest: false })) };
trail.line.frustumCulled = false; trail.line.renderOrder = 9; scene.add(trail.line);
function trailReset() { trail.pts.length = 0; trail.t = 0; trail.line.geometry.dispose(); trail.line.geometry = new THREE.BufferGeometry(); }
function trailStep(dt) {
  if (!auto.active) return;
  trail.t += dt; if (trail.t < 0.08) return; trail.t = 0;
  const p = robot.group.position, last = trail.pts[trail.pts.length - 1];
  if (last && Math.hypot(last.x - p.x, last.z - p.z) < 0.15) return;                 // standing still: nothing to add
  trail.pts.push(new THREE.Vector3(p.x, 0.25, p.z));
  trail.line.geometry.dispose(); trail.line.geometry = new THREE.BufferGeometry().setFromPoints(trail.pts);
}
function finishRoute() {
  const seconds = 60 - run.t, points = scoreSkills({ field, objects, robot, robotAtToggle: (id) => toggleInReach() === id }).total;
  const worst = auto.drops.length ? Math.max(...auto.drops) : null;
  const dropNote = worst === null ? '' : ` ${auto.drops.length} drops, the worst ${Number.isFinite(worst) ? worst.toFixed(2) + ' in' : 'nowhere near'} off the Goal's axis.`;
  auto.result = { seconds, points, notes: auto.log.slice(), drops: auto.drops.slice() };
  stopRoute();
  run.active = false; run.over = true; showRun();           // the clock stops with the route, like a Skills Stop Time (RSC5)
  say(`Route finished in <b>${seconds.toFixed(1)} s</b> with <b>${points}</b> points.` + (auto.log.length ? ' ' + auto.log.length + ' step(s) did not go as written; see the Route menu.' : ''), 12);
  $('route-note').textContent = `Last run: ${seconds.toFixed(1)} s, ${points} points.` + (auto.log.length ? ' ' + auto.log.join('; ') : ' Every step ran as written.') + dropNote;
}
// Both route buttons (the one in the panel and the one beside the clock) start or stop the same real-time run.
// In Edit mode they play the editor's working copy, and fromStep (a step number from 0) skips ahead to it.
async function toggleRoute(e, fromStep = null) {
  if (auto.active) { stopRoute(); run.active = false; run.over = true; showRun(); }
  else {
    if (editor?.on) await editor.sync();
    if (!route.steps.length) say('The route file has not been read. Open the Route menu and press "Read the file again".', 6);
    else if (startRoute() && Number.isInteger(fromStep) && fromStep > 0) { ff.to = fromStep; say(`Running quickly up to step ${fromStep + 1}, then at real speed.`, 4); skipAhead(); }
  }
  showRun(); showRouteButtons(); refreshStatus();
}
$('btn-route-run').addEventListener('click', toggleRoute);
$('btn-route-hud').addEventListener('click', toggleRoute);

// ---------- loop ----------
// Post-processing: ambient occlusion so contact areas and recesses read clearly. Falls back to plain rendering.
let composer = null, gtao = null, useAO = true;
try {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { samples: 4, type: THREE.HalfFloatType });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  gtao = new GTAOPass(scene, camera, size.x, size.y);
  gtao.updateGtaoMaterial({ radius: 3.2, distanceExponent: 1.4, thickness: 2.0, scale: 1.15, samples: 12, distanceFallOff: 1.0 });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  gtao.blendIntensity = 0.85;
  composer.addPass(gtao);
  composer.addPass(new OutputPass());
} catch (err) { console.warn('Ambient occlusion unavailable:', err); composer = null; }
$('btn-ao').classList.toggle('on', !!composer);
$('btn-ao').addEventListener('click', (e) => { if (!composer) return; useAO = !useAO; e.target.classList.toggle('on', useAO); });

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  // The side menu covers the left edge, so the picture is centred on what it leaves free, not on the window.
  const rail = document.body.classList.contains('clean') ? 0 : parseFloat(getComputedStyle(document.body).getPropertyValue('--rail-w')) || 0;
  if (rail) camera.setViewOffset(w, h, -rail / 2, 0, w, h); else camera.clearViewOffset();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
}
window.addEventListener('resize', resize); resize();
// Settings page (settings.js): picture quality, lighting, background, sound. It asks for a pixel ratio through
// applyPixelRatio, which also resizes the ambient-occlusion buffers.
settings = initSettings({ scene, renderer, lights: { key, fill, hemi }, field, store, say,
  applyPixelRatio: (ratio) => { renderer.setPixelRatio(ratio); resize(); } });
// Route menu, Edit mode (route-editor.js), and the routes saved from it (serve.ps1 keeps them in the static folder).
const tuning = initTuning({ say });
robotLink = initRobotLink({ onTune: tuning.line, scene, toScene, routeToField, pose, odo, auto, ROBOT, FIELD, say, store, toggleRoute,
  startFree: () => { resetAll(); run.active = true; showRun(); showRouteButtons(); refreshStatus(); },
  routeLabel: () => routePick?.label ?? null, score: () => scoreSkills({ field, objects, robot, robotAtToggle: (id) => toggleInReach() === id }).total });
editor = initRouteEditor({ scene, camera, canvas, controls, auto, say, store, readRoute, toggleRoute, pickRoute, setView, placePage, routePick: () => routePick });
loadUserRoutes().then((ok) => {
  editor.saveAvailable(ok); showRoutePicks();
  const kept = store.get('route:pick'), mine = kept?.startsWith('mine:') && ROUTES.find((r) => r.id === kept);
  if (mine && !auto.active) pickRoute(mine.id, { remember: false });
});
refreshMeasure(); showMech(); showRun();
statusEl.textContent = '';

const clock = new THREE.Clock();
const lastRobot = robot.group.position.clone();
let uiClock = 0;
// one simulation step; also callable from the console to run faster than real time (sim.tick)
// ---------- odometry on screen ----------
// Odometry on screen. A light blue outline on the tiles is where the robot
// BELIEVES it is (its odometry: one tracking wheel and the inertial sensor, blind to sideways movement); the
// robot itself is where it really is. The line at the bottom left gives the believed position in the route
// file's coordinates and how far off it is. It runs all the time, also while you drive by hand.
const odoView = { on: true, group: new THREE.Group(), t: 0 };
{
  const L = ROBOT.chassis.railLength.value / 2, W = ROBOT.chassis.outerWidth.value / 2;
  const mat = new THREE.LineBasicMaterial({ color: 0x39d0ff, transparent: true, opacity: 0.95, depthTest: false });
  const line = (pts) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(([x, z]) => new THREE.Vector3(x, 0, z))), mat); l.renderOrder = 10; l.frustumCulled = false; odoView.group.add(l); };
  line([[-L, -W], [L, -W], [L, W], [-L, W], [-L, -W]]);                                     // the drive base
  line([[0, 0], [L + 3, 0], [L + 1.5, -1.2], [L + 3, 0], [L + 1.5, 1.2]]);                   // which way it believes it faces
  line([[-0.8, 0], [0.8, 0]]); line([[0, -0.8], [0, 0.8]]);
  scene.add(odoView.group);
}
function showOdometry(dt) {
  odoView.group.visible = odoView.on;
  odoView.group.position.copy(toScene(odo.x, odo.y, 0.4)); odoView.group.rotation.set(0, odo.heading, 0);
  odoView.t += dt; if (odoView.t < 0.1) return; odoView.t = 0;
  const el = $('odo-hud'); if (!el) return;
  el.hidden = !odoView.on; if (!odoView.on) return;
  const H = FIELD.insideWallToWall / 2, deg = (r) => { let d = r * 180 / Math.PI; while (d > 180) d -= 360; while (d <= -180) d += 360; return d; };
  const off = Math.hypot(odo.x - pose.x, odo.y - pose.y), offH = Math.abs(deg(odo.heading - pose.heading));
  el.innerHTML = `<b>Odometry</b> x ${(odo.x - H).toFixed(1)} &nbsp;y ${(odo.y - H).toFixed(1)} &nbsp;heading ${deg(odo.heading).toFixed(1)}&deg; &nbsp;&middot;&nbsp; off by <b>${off.toFixed(2)} in</b>, ${offH.toFixed(1)}&deg; &nbsp;&middot;&nbsp; sideways not seen: ${(odo.blind ?? 0).toFixed(1)} in`;
}
$('btn-odo')?.addEventListener('click', (e) => { odoView.on = !odoView.on; e.target.classList.toggle('on', odoView.on); });

function tick(dt) {
  // Bring the robot's and the objects' world positions up to date before anything reads them. Three.js only does
  // this when a picture is drawn, so the claw, intake and flipper positions a step worked from were those of the
  // last picture: up to a few steps old at 60 pictures a second, and hundreds old in a fast test or a background
  // window. The same route then scored differently from run to run (route 20 with no errors: 88 in 3 runs of 8;
  // with this, 88 every time). Found 2026-12-01 while testing "Play from step".
  robot.group.updateMatrixWorld(true); objectRoot.updateMatrixWorld(true);
  if (run.active) { run.t -= dt; if (run.t <= 0) { run.t = 0; run.active = false; run.over = true; } }
  stepRoute(dt);
  stepDrive(dt);
  stepToggles(dt);
  stepLoader(dt); stepLoaderSlides(dt);
  if (physics?.enabled) physics.step(dt);
  trailStep(dt);
  showOdometry(dt);
  updateAim();
  // a preset follows the Goal the claw is actually over, unless the lift has been moved by hand since
  if (preset.goal && aim.goal && aim.goal !== preset.at && !preset.manual) { preset.goal = goalType(aim.goal); applyPreset(); }
}
// Advance the simulation by a stretch of real time, always in steps of exactly 1/120 s - the physics engine's own
// step - whatever the screen's frame rate is. It used to take one step per frame (1/60 s on most screens), and the
// route then behaved differently on screen from the way it had been tuned: stepped at 1/60 s, two of the four match
// loads were dragged off the stack (38 points instead of 58). What is left over from a frame is carried into the
// next one. A slow frame (up to a quarter of a second) is caught up, so a run keeps to real time.
const SIM_STEP = 1 / 120;
let stepDebt = 0;
function advance(realSeconds) {
  stepDebt += Math.min(realSeconds, 0.25);
  while (stepDebt >= SIM_STEP - 1e-9) { tick(SIM_STEP); stepDebt -= SIM_STEP; }
}
// ---------- "Collision shapes" view: draws what the physics engine collides with, over the model ----------
// Green: the robot's parts. Orange: Goals and walls. Blue: loose Pins and Cups. What the picture shows and what
// the physics uses are built separately, so this is the way to see that they agree.
const shapeView = { group: new THREE.Group(), drawn: new Map(), on: false,
  mats: { robot: new THREE.LineBasicMaterial({ color: 0x35e06a }), field: new THREE.LineBasicMaterial({ color: 0xff9a2e }), object: new THREE.LineBasicMaterial({ color: 0x4aa8ff }) } };
shapeView.group.visible = false; scene.add(shapeView.group);
function drawShapes() {
  if (!shapeView.on || !physics) return;
  const seen = new Set();
  for (const s of physics.shapes()) {
    seen.add(s.id);
    let line = shapeView.drawn.get(s.id);
    if (!line) {
      const geo = s.half ? new THREE.BoxGeometry(s.half[0] * 2, s.half[1] * 2, s.half[2] * 2)
        : s.radius ? new THREE.CylinderGeometry(s.radius, s.radius, s.halfHeight * 2, 16)
        : new ConvexGeometry(Array.from({ length: s.points.length / 3 }, (_, k) => new THREE.Vector3(s.points[k * 3], s.points[k * 3 + 1], s.points[k * 3 + 2])));
      line = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), shapeView.mats[s.owner]);
      geo.dispose();
      shapeView.group.add(line); shapeView.drawn.set(s.id, line);
    }
    line.position.fromArray(s.p); line.quaternion.fromArray(s.q);
  }
  for (const [id, line] of shapeView.drawn) if (!seen.has(id)) { shapeView.group.remove(line); line.geometry.dispose(); shapeView.drawn.delete(id); }
}
$('btn-shapes').addEventListener('click', (e) => { shapeView.on = !shapeView.on; shapeView.group.visible = shapeView.on; e.target.classList.toggle('on', shapeView.on); });

let lastLift = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.25);
  if (ff.to === null) advance(dt);            // while "Play from step" skips ahead, skipAhead() does the stepping
  settings.frame({ v: drive.v, w: drive.w, intake: robot.state.intake, rollers: robot.state.rollers, liftMoving: Math.abs(robot.state.liftDeg - lastLift) > 0.5 }); lastLift = robot.state.liftDeg;
  settings.watchFrame(dt);
  drawShapes();
  robotLink?.frame(dt);
  if (follow) { const d = robot.group.position.clone().sub(lastRobot); camera.position.add(d); controls.target.add(d); }
  lastRobot.copy(robot.group.position);
  uiClock += dt;
  if (uiClock > 0.2) { uiClock = 0; refreshScore(); refreshStatus(); showRun(); }
  controls.update();
  if (title.on) title.render(); else if (composer && useAO) composer.render(); else renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

// handles for inspection from the console / automated checks
window.sim = { scene, camera, controls, robot, field, objects, pose, setView, setMech, applyPose, studio, macros, preset, target, keys, run, tick, resetAll, driveMix, stickCurve, toggleInReach, flipperReach, flip, readDistance, wallFix, loaderInReach, loads, loadMode, pushToggle, stackTop, aim, held, route, routeToField, ROUTE_URL, routes: ROUTES, pickRoute, get routePick() { return routePick; }, get editor() { return editor; }, get robotLink() { return robotLink; }, setFieldMode, get fieldMode() { return fieldMode; }, ff, toggleRoute, auto, noise, odo, startRoute, stopRoute, readRoute, advance,
  score: () => scoreSkills({ field, objects, robot, robotAtToggle: (id) => toggleInReach() === id }), get physics() { return physics; }, THREE };
attachTests(window.sim);
{ const ld = $('loading'); ld.classList.add('done'); setTimeout(() => ld.remove(), 400); }   // everything is built: fade out the loading screen
