#pragma once

#include "api.h"

namespace drive {
class Drivetrain;
}

namespace sim_link {

// Sends the robot's state to Main Skills Sim, ten times a second, as lines on
// the program's output (the same output `pros terminal` shows). The desktop app
// reads them through the controller's or the brain's USB cable, draws the real
// robot on the simulated field, drives the simulated robot with the same sticks
// and starts the simulator's route when Autonomous starts. Nothing is ever read
// back, so the robot behaves the same with or without the app.
//
// One line every 100 ms:
//   @sim 1 MS MODE X Y HEADING LY LX RY RX BUTTONS
//     MS        pros::millis()
//     MODE      a = autonomous, d = driver control, x = disabled
//     X Y       odometry position, inches, in the robot code's field frame
//               (include/localization/field_config.hpp)
//     HEADING   odometry heading, degrees (the odometry itself keeps radians)
//     LY LX RY RX   controller sticks, -127..127
//     BUTTONS   controller buttons as a number: L1 1, L2 2, R1 4, R2 8, Up 16,
//               Down 32, Left 64, Right 128, X 256, B 512, Y 1024, A 2048
// and every 5 s, so the app knows which program it is talking to:
//   @sim hello CODE_NAME
void start(drive::Drivetrain& drivetrain, pros::Controller& controller,
           const char* code_name);

}  // namespace sim_link
