# BatmanRobotCode

Robot code for 47874R BATMAN (PROS, VEX V5), and the simulators that go with it.

## Main Skills Sim

The main simulator is in [main-skills-sim](main-skills-sim). To start it on Windows, double-click
`main-skills-sim\Start simulator.cmd`, then press **Auto Skills** to watch a Skills route. Nothing has to be
installed. Its [README](main-skills-sim/README.md) explains the rest.

Its Skills routes belong to the robot program in
[BATMAN-47874R-Skills](https://github.com/KingBear6725/BATMAN-47874R-Skills), not to the routines in this
repository's `src` and `static` folders.

## Auton designer

[tools/auton-designer](tools/auton-designer) is the older simulator. It builds and plays the `.auton.txt` files
in `static` that the robot code here reads.

## Robot code

Open this folder as a PROS project and build it with `pros make`. `include/robot/robot_mode.hpp` picks the robot
(`ACTIVE_ROBOT` 1 or 2).
