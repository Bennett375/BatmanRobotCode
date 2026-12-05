# BatmanRobotCode

Robot code for 47874R BATMAN (PROS, VEX V5), and the simulators that go with it.

## Main Skills Sim

The main simulator is in [main-skills-sim](main-skills-sim). On Windows, double-click **Main Skills Sim.exe** in
that folder, then press **Auto Skills** to watch a Skills route. Nothing has to be installed, and it works without
internet. Its [README](main-skills-sim/README.md) explains the rest, and how to open it in a browser instead.

Its Skills routes belong to the robot program in
[BATMAN-47874R-Skills](https://github.com/KingBear6725/BATMAN-47874R-Skills), not to the routines in this
repository's `src` and `static` folders.

## Auton designer

[tools/auton-designer](tools/auton-designer) is the older simulator. It builds and plays the `.auton.txt` files
in `static` that the robot code here reads.
Its VS Code MCP integration can start and monitor those routes in a local
simulation; see the [MCP setup](tools/auton-designer/README.md#mcp-simulation-tools).

## Robot code

Open this folder as a PROS project and build it with `pros make`. `include/robot/robot_mode.hpp` picks the robot
(`ACTIVE_ROBOT` 1 or 2).
