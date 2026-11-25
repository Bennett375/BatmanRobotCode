# Override autonomous designer

Open `index.html` in any modern browser. It is dependency-free and runs entirely
locally. Draw or drag the spine points, select either LemLib boomerang motion or
turn-drive-turn motion, attach a registered mechanism action, then download the
routine into this project's `static/` folder.

Use **Import routine** to open an existing project `.auton.txt` or sampled
PATH.JERRYIO export. The importer reads its point section, headings, speed,
route/match directives, action directives, and script commands. **Save draft**
stores the editable routine in this browser only; **Download routine** creates
the robot file for `static/`.

`static/override-game.auton.txt` and `static/override-skills.auton.txt` are
editable starting routines in the new format. Select routine number 5 or 6,
respectively, to run them; tune their coordinates for the robot's actual start
pose before using them on a field.

The current Robot One lambda routines are also faithfully migrated as ordered
script routines: `static/current-full-points.auton.txt`,
`static/current-skills.auton.txt`, and `static/current-single-point.auton.txt`.
They retain relative drives, turns, delays, and mechanism calls through
`#AUTON-COMMAND` entries, so no unknown absolute field pose is invented.

Script `drive` commands are drawn as editable field points even though they stay
`#AUTON-COMMAND drive <inches>` steps in the exported file. Each point inherits
the heading established by the preceding `turn` commands. Drag a drive point
along its heading axis to change that command's distance; perpendicular motion
is ignored. Clicking an empty part of the field appends a new `drive` step from
the current end pose, and the simulation follows the same drive/turn sequence.
The single point in the `#PATH-POINTS-START` section is the script's start pose.

The output keeps the project’s existing `#PATH-POINTS-START` point schema. The
additional comment directives are deliberately ignored by PATH.JERRYIO and are
read by `AutonQueue`:

```
#AUTON-MODE GAME
#AUTON-ROUTE BOOMERANG
#AUTON-ACTION 3 intake_in
```

Actions may carry numeric arguments after their name. For example,
`#AUTON-ACTION 3 wait 100` waits 100 ms; `intake_in 80` runs that action at
80. Register value-aware behavior with `register_parameterized_action`.

An action name must be registered with `AutonRoutine::register_named_action` in
robot code. This is intentional: routine files select safe, compiled functions;
they never run arbitrary text. Ordinary lambda-based `AutonRoutine`s still work.
