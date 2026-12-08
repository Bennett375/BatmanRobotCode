#include "robot/sim_link.hpp"

#include "drivetrain/drivetrain.hpp"
#include "localization/odometry.hpp"

#include <cmath>
#include <cstdint>
#include <cstdio>

namespace sim_link {
namespace {

constexpr std::uint32_t kPeriodMs = 100;    // a line is about 50 bytes, so 500 bytes a second
constexpr std::uint32_t kHelloMs = 5000;
constexpr double kPi = 3.14159265358979323846;

drive::Drivetrain* link_drivetrain = nullptr;
pros::Controller* link_controller = nullptr;
const char* link_code_name = "robot";

int buttons(pros::Controller& c) {
    static const pros::controller_digital_e_t order[] = {
        pros::E_CONTROLLER_DIGITAL_L1,    pros::E_CONTROLLER_DIGITAL_L2,
        pros::E_CONTROLLER_DIGITAL_R1,    pros::E_CONTROLLER_DIGITAL_R2,
        pros::E_CONTROLLER_DIGITAL_UP,    pros::E_CONTROLLER_DIGITAL_DOWN,
        pros::E_CONTROLLER_DIGITAL_LEFT,  pros::E_CONTROLLER_DIGITAL_RIGHT,
        pros::E_CONTROLLER_DIGITAL_X,     pros::E_CONTROLLER_DIGITAL_B,
        pros::E_CONTROLLER_DIGITAL_Y,     pros::E_CONTROLLER_DIGITAL_A};
    int bits = 0;
    for (int i = 0; i < 12; ++i) {
        if (c.get_digital(order[i])) {
            bits |= 1 << i;
        }
    }
    return bits;
}

void link_task() {
    localization::Pose pose{};
    std::uint32_t last_hello = 0;
    bool first = true;
    while (true) {
        const std::uint32_t now = pros::millis();
        if (first || now - last_hello >= kHelloMs) {
            std::printf("@sim hello %s\n", link_code_name);
            last_hello = now;
            first = false;
        }
        // try_pose never waits for a filter update; when the snapshot is busy
        // the last pose is sent again.
        link_drivetrain->odometry().try_pose(pose, 2);
        const char mode = pros::competition::is_disabled()     ? 'x'
                          : pros::competition::is_autonomous() ? 'a'
                                                               : 'd';
        pros::Controller& c = *link_controller;
        std::printf("@sim 1 %lu %c %.2f %.2f %.1f %d %d %d %d %d\n",
                    static_cast<unsigned long>(now), mode,
                    pose.position.x.get_value(), pose.position.y.get_value(),
                    pose.heading.get_value() * 180.0 / kPi,
                    static_cast<int>(c.get_analog(pros::E_CONTROLLER_ANALOG_LEFT_Y)),
                    static_cast<int>(c.get_analog(pros::E_CONTROLLER_ANALOG_LEFT_X)),
                    static_cast<int>(c.get_analog(pros::E_CONTROLLER_ANALOG_RIGHT_Y)),
                    static_cast<int>(c.get_analog(pros::E_CONTROLLER_ANALOG_RIGHT_X)),
                    buttons(c));
        std::fflush(stdout);
        pros::delay(kPeriodMs);
    }
}

}  // namespace

void start(drive::Drivetrain& drivetrain, pros::Controller& controller,
           const char* code_name) {
    if (link_drivetrain != nullptr) {
        return;  // already running
    }
    link_drivetrain = &drivetrain;
    link_controller = &controller;
    link_code_name = code_name;
    pros::Task::create([]() { link_task(); }, "Sim link");
}

}  // namespace sim_link
