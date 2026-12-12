#include "controller/controller.hpp"
#include "drivetrain/drivetrain.hpp"
#include "gui/log.hpp"
#include "hardware/imu.hpp"
#include "hardware/motor.hpp"
#include "hardware/color_sensor.hpp"
#include "localization/odometry.hpp"
#include "localization/tracking_wheel.hpp"
#include "localization/field_config.hpp"
#include "robot/claw.hpp"
#include "robot/controls.hpp"
#include "robot/diddler.hpp"
#include "robot/intake.hpp"
#include "robot/lift.hpp"
#include "robot/sim_link.hpp"
#include "utils/timer.hpp"
#include "autonomous/auton_queue.hpp"
#include "gui/log.hpp"
#include "gui/screen.hpp"

#include "robot/robot_mode.hpp"

#include "lemlib/asset.hpp"
#include "lemlib/api.hpp"
#include "lemlib/pid.hpp"

#include <algorithm>
#include <array>
#include <atomic>
#include <cerrno>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <memory>
#include <string>
#include <string_view>
#include <vector>


ASSET(routine_jerry_io_txt);
ASSET(test_path_txt);
ASSET(skills_route_22_auton_json);
ASSET(route_22_edited_auton_json);
ASSET(override_skills_auton_json);
ASSET(current_full_points_auton_txt);
ASSET(current_skills_auton_txt);
ASSET(current_single_point_auton_txt);
ASSET(single_pin_routine_auton_json);
ASSET(single_pin_routine_reflected_auton_json);
ASSET(edited_22_auton_json);
ASSET(two_pin_routine_auton_json);

// 12: Two Pin experimental (1st pin consistent, second pin...)
// 11: Right quadrant single pin
// 10: Left quadrant single pin
inline constexpr int robot_one_routine_number = 10;
inline constexpr int robot_two_routine_number = 1;

inline constexpr double b_gain = 2.0;
inline constexpr double damping_ratio = 0.7;
inline constexpr double track_width = 10.5;
// Match this to the installed drive motor cartridge.
inline constexpr float drive_motor_rpm = 600.0f;
// Set true to select the parallel LemLib example routine below.
inline constexpr bool use_lemlib_autonomous = true;
inline constexpr double auton_max_speed = 12.0;
inline constexpr double auton_max_accel = 10.0;
inline constexpr double auton_curve_accel = 36.0;

inline constexpr double point_Q = 0.05;
inline constexpr double point_R = 0.2;
inline constexpr double heading_Q = 0.01;
inline constexpr double heading_R = 0.1;
inline constexpr double tracking_Q = 0.05;
inline constexpr double tracking_R = 0.2;

// Skills run (route 22) turns the Toggle to the red Alliance face; a blue or
// yellow face is a different run's scoring colour.
inline const hardware::RGB target_toggle_color = hardware::Color::RED;


#if ACTIVE_ROBOT == 1
inline constexpr int inertial_port = 7;
#else
inline constexpr int inertial_port = 10;
#endif
inline constexpr int vision_port = 2;
inline constexpr double focal_length = 1.0;
inline constexpr int deadzone = 5;
inline constexpr double action_tolerance = 1.0;

inline constexpr hardware::InertialMounting inertial_mounting =
    hardware::InertialMounting::UPRIGHT;

math::real test_value = 5.0;

inline constexpr double wheel_diameter = 2.757;
inline constexpr double wheel_radius = wheel_diameter / 2.0;
inline constexpr double wheel_base = track_width;

inline constexpr int tracking_wheel_port = 12;
// Effective radius calibrated to correct the observed 2:1 travel mismatch.
inline constexpr double tracking_wheel_radius = 1.0;

// Distance from the robot's centerline to the tracking wheel, positive to the left.
// Zero for a wheel mounted in the middle of the robot.
inline constexpr double tracking_wheel_lateral_offset = 0.0;

// Set false to keep distance-sensor readings out of odometry's pose
// corrections without changing their port settings.
inline constexpr bool use_distance_sensors = false;

// Robot-center-relative range sensors. These objects own their underlying
// devices and replace the previous loose port/offset constants.
inline localization::DistanceSensor distance_sensor_x_left(
    use_distance_sensors ? 13 : 0, math::Point(0.0, 0.0), math::PI / 2.0);
inline localization::DistanceSensor distance_sensor_x_right(
    use_distance_sensors ? 19 : 0, math::Point(0.0, 0.0),
    3.0 * math::PI / 2.0);
// The front sensor also keeps the robot against the Toggle during an
// autonomous toggle, so it is always created even when odometry corrections
// are off.
inline localization::DistanceSensor distance_sensor_y_forward(
    18, math::Point(7.878, 0.0), 0.0);
inline localization::DistanceSensor distance_sensor_y_backward(
    use_distance_sensors ? 16 : 0, math::Point(7.0, 3.0), math::PI);

// 0 builds normal autonomous; pass -DDISTANCE_SENSOR_CALIBRATION_MODE=1 to
// calibrate distance-sensor offsets during Driver Control.
#ifndef DISTANCE_SENSOR_CALIBRATION_MODE
#define DISTANCE_SENSOR_CALIBRATION_MODE 0
#endif
#if DISTANCE_SENSOR_CALIBRATION_MODE != 0 && \
    DISTANCE_SENSOR_CALIBRATION_MODE != 1
#error "DISTANCE_SENSOR_CALIBRATION_MODE must be 0 or 1"
#endif
// Hardware Component Initialization
inline hardware::Motor drive_motor_1(
#if ACTIVE_ROBOT == 1
    -20
#else
    4
#endif
);

inline hardware::Motor drive_motor_2(
#if ACTIVE_ROBOT == 1
    -3
#else
    -11
#endif
);

inline hardware::Motor drive_motor_3(
#if ACTIVE_ROBOT == 1
    9
#else
    -6
#endif
);

inline hardware::Motor drive_motor_4(
#if ACTIVE_ROBOT == 1
    1
#else
    5
#endif
);

// Drivetrain configuration mapping
inline constexpr bool swap_drive_sides = false;

inline const std::vector<hardware::Motor*> drive_motor_1_and_2 = { &drive_motor_1, &drive_motor_2 };
inline const std::vector<hardware::Motor*> drive_motor_3_and_4 = { &drive_motor_3, &drive_motor_4 };

inline const std::vector<hardware::Motor*>& left_motor_ptrs  = swap_drive_sides ? drive_motor_3_and_4 : drive_motor_1_and_2;
inline const std::vector<hardware::Motor*>& right_motor_ptrs = swap_drive_sides ? drive_motor_1_and_2 : drive_motor_3_and_4;

inline hardware::MotorGroup left_motors(left_motor_ptrs);
inline hardware::MotorGroup right_motors(right_motor_ptrs);

// Conditional Architecture Setup: Robot One vs Robot Two
#if ACTIVE_ROBOT == 1

inline localization::TrackingWheel tracking_wheel(
    tracking_wheel_port,
    true,
    tracking_wheel_radius,
    tracking_wheel_lateral_offset
);
inline lemlib::TrackingWheel lemlib_tracking_wheel(
    &tracking_wheel.pros_sensor(),
    static_cast<float>(tracking_wheel_radius * 2.0),
    static_cast<float>(-tracking_wheel_lateral_offset)
);

inline robot::Intake intake(10);
inline util::Timer timer;

inline hardware::Motor lift_motor_1(-8);
inline hardware::Motor lift_motor_2(11);
inline hardware::RotationSensor roller_claw_rot_sensor(21);
inline const std::vector<hardware::Motor*> lift_motor_ptrs = { &lift_motor_1, &lift_motor_2 };
inline hardware::MotorGroup lift_motors(lift_motor_ptrs);
inline robot::Lift lift(lift_motors);
inline double roller_gear_ratio = 0.25;
inline constexpr int color_sensor_port = 2;
inline hardware::ColorSensor color_sensor(color_sensor_port);

inline robot::RollerClaw roller(14, 6, roller_gear_ratio,
                                &roller_claw_rot_sensor);

inline robot::RobotOneControls operator_controls;

void configure_operator_controls() {
    operator_controls = robot::make_robot_one_controls(intake, lift, roller);
}

#else // Robot Two Layout

inline hardware::Motor lift_motor_1(14);
inline hardware::Motor lift_motor_2(-20);
inline const std::vector<hardware::Motor*> lift_motor_ptrs = { &lift_motor_1, &lift_motor_2 };
inline hardware::MotorGroup lift_motors(lift_motor_ptrs);
inline robot::Lift lift(lift_motors);

inline hardware::Motor arm_motor_1(7);
inline hardware::Motor arm_motor_2(-3);
inline const std::vector<hardware::Motor*> arm_motor_ptrs = { &arm_motor_1, &arm_motor_2 };
inline hardware::MotorGroup arm_motors(arm_motor_ptrs);
robot::Diddler diddler(1);

inline robot::Claw claw(8);

inline robot::RobotTwoControls operator_controls;

void configure_operator_controls() {
    operator_controls = robot::make_robot_two_controls(claw, arm_motors, lift, diddler);
}

#endif

inline pros::Controller* master = nullptr;
inline hardware::InertialSensor* inertial_sensor = nullptr;
inline localization::Odometry* odometry = nullptr;
inline drive::Drivetrain* drivetrain = nullptr;
inline lemlib::Chassis* lemlib_chassis = nullptr;
inline controller::Controller* operator_controller = nullptr;
inline debug::Screen* debug_screen = nullptr;
inline auton::AutonQueue* auton_queue = nullptr;

#if ACTIVE_ROBOT == 1
// Front distance, in inches, past which the robot is treated as no longer
// against the Toggle while it is toggling.
inline constexpr double toggle_engage_distance_in = 7.0;
// Furthest the V5 distance sensor reports, in millimeters. PROS returns
// PROS_ERR for a failed read, so reject anything outside the sensor's range.
inline constexpr double toggle_distance_max_mm = 2000.0;
// Smallest correction, so a reading just past the threshold still nudges the
// robot forward.
inline constexpr double toggle_engage_min_drive_in = 0.5;
// Push slightly past the threshold so the flippers stay in contact.
inline constexpr double toggle_engage_push_in = 1.0;
// Never chase a bad reading farther than this in one correction.
inline constexpr double toggle_engage_max_drive_in = 4.0;
// Time the Toggle is given to settle before the final colour check, so a face
// that is still coasting past the sensor is not confirmed.
inline constexpr std::uint32_t toggle_final_check_ms = 100;
// Budget used by the designer action when the route does not name one.
inline constexpr double toggle_designer_budget =
    8.0 * robot::toggle_quarter_degrees;
// Attempts allowed when a toggle has to be repeated to confirm the colour.
inline constexpr int toggle_max_attempts = 8;

// Called on every colour poll while toggling. If the front distance sensor
// says the Toggle is farther away than toggle_engage_distance_in, drive
// forward to get back against it. A missing sensor reads as not-finite and is
// ignored. Returns true when it drove forward.
bool keep_toggle_engaged() {
    const double millimetres = distance_sensor_y_forward.get_distance();
    if (!std::isfinite(millimetres) || millimetres < 0.0 ||
        millimetres > toggle_distance_max_mm) {
        return false;
    }
    const double inches = millimetres / 25.4;
    if (inches <= toggle_engage_distance_in) return false;
    const double drive_inches = math::clamp(
        inches - toggle_engage_distance_in + toggle_engage_push_in,
        toggle_engage_min_drive_in, toggle_engage_max_drive_in);
    drivetrain->lemlib_drive_fwd(drive_inches);
    pros::delay(10);
    return true;
}

// Spin the flippers until target_toggle_color is confirmed at rest.
//
// toggle_to_color samples the colour continuously while the flippers turn and
// confirms the reading at rest, so the move stops on the right face instead of
// after a fixed number of quarter-turns. keep_toggle_engaged runs on every
// poll, so the robot also drives forward whenever it drifts too far from the
// Toggle. The colour is checked once more after the flippers stop, because the
// Toggle can settle onto a neighbouring face and the route drives away as soon
// as this returns.
bool toggle_until_confirmed(double max_degrees) {
    for (int attempt = 0; attempt < toggle_max_attempts; ++attempt) {
        if (!intake.toggle_to_color(color_sensor, target_toggle_color,
                                    robot::toggle_speed, max_degrees, 10, 2,
                                    keep_toggle_engaged)) {
            continue;
        }
        // A blind fallback turn cannot be confirmed; toggle_to_color already
        // reports it complete, so accept it.
        if (!color_sensor.is_installed()) return true;
        pros::delay(toggle_final_check_ms);
        if (color_sensor.get_color() == target_toggle_color) return true;
    }
    debug::log::warn("toggle: target color not reached");
    return false;
}

void toggle_until_target_color() {
    toggle_until_confirmed(toggle_designer_budget);
}
#endif

// These are the action names a .auton.json routine can use.  Keep the
// implementation here, next to the robot-specific mechanisms, while the file
// format itself remains portable between routines.
void register_designer_actions() {
#if ACTIVE_ROBOT == 1
    auton::AutonRoutine::register_parameterized_action(
        "toggle_until_color", [](const std::vector<double>&) {
            toggle_until_target_color();
        });
    auton::AutonRoutine::register_parameterized_action(
        "drive", [](const std::vector<double>& v) {
            if (!v.empty()) drivetrain->lemlib_drive_fwd(v[0]);
        });
    auton::AutonRoutine::register_parameterized_action(
        "turn", [](const std::vector<double>& v) {
            if (!v.empty()) drivetrain->lemlib_turn_to_heading(
                math::angle<math::AngleUnits::DEGREES>(v[0]));
        });
    auton::AutonRoutine::register_parameterized_action("intake_in", [](const std::vector<double>& v) { intake.in(v.empty() ? 127.0 : v[0]); });
    auton::AutonRoutine::register_parameterized_action("intake_out", [](const std::vector<double>& v) { intake.out(v.empty() ? 127.0 : v[0]); });
    auton::AutonRoutine::register_named_action("intake_stop", [] { intake.stop(); });
    auton::AutonRoutine::register_parameterized_action("roller_up", [](const std::vector<double>& v) { roller.up_async(v.empty() ? 127.0 : v[0]); });
    auton::AutonRoutine::register_parameterized_action("roller_down", [](const std::vector<double>& v) { roller.down(v.empty() ? 100.0 : v[0]); });
    auton::AutonRoutine::register_parameterized_action("lift_up", [](const std::vector<double>& v) { lift.up(v.empty() ? 127.0 : v[0]); });
    auton::AutonRoutine::register_parameterized_action("lift_down", [](const std::vector<double>& v) { lift.down(v.empty() ? 127.0 : v[0]); });
    auton::AutonRoutine::register_parameterized_action("roller_intake", [](const std::vector<double>& v) { roller.intake(v.empty() ? 100.0 : v[0]); });
    auton::AutonRoutine::register_parameterized_action("roller_outtake", [](const std::vector<double>& v) { roller.outtake(v.empty() ? 100.0 : v[0]); });
    auton::AutonRoutine::register_parameterized_action("roller_persistent", [](const std::vector<double>& v) { roller.start_persistent_intake(v.empty() ? 30.0 : v[0]); });
    auton::AutonRoutine::register_named_action("roller_stop_persistent", [] { roller.stop_persistent_intake(); });
    auton::AutonRoutine::register_parameterized_action("roller_outtake_for", [](const std::vector<double>& v) { if (v.size() >= 2) roller.outtake_for(v[0], static_cast<std::uint32_t>(v[1])); });
    auton::AutonRoutine::register_parameterized_action("roller_spin_to", [](const std::vector<double>& v) { if (v.size() >= 2) roller.spin_to(v[0], v[1]); });
    auton::AutonRoutine::register_parameterized_action("lift_up_to", [](const std::vector<double>& v) { if (!v.empty()) lift.up_to(v[0]); });
    auton::AutonRoutine::register_parameterized_action("lift_down_to", [](const std::vector<double>& v) { if (!v.empty()) lift.down_to(v[0]); });
#else
    auton::AutonRoutine::register_parameterized_action("lift_up", [](const std::vector<double>& v) { lift.up(v.empty() ? 127.0 : v[0]); });
    auton::AutonRoutine::register_parameterized_action("lift_down", [](const std::vector<double>& v) { lift.down(v.empty() ? 127.0 : v[0]); });
    auton::AutonRoutine::register_parameterized_action("claw_open", [](const std::vector<double>& v) { claw.open(v.empty() ? 100.0 : v[0]); });
    auton::AutonRoutine::register_parameterized_action("claw_close", [](const std::vector<double>& v) { claw.close(v.empty() ? 100.0 : v[0]); });
#endif
    auton::AutonRoutine::register_parameterized_action(
        "wait", [](const std::vector<double>& values) {
            const double milliseconds = values.empty() ? 100.0 : values[0];
            pros::delay(static_cast<std::uint32_t>(
                math::clamp(milliseconds, 0.0, 15000.0)));
        });
}

// ---------- command handlers for the simulator's route dialect ----------
// A batman.auton v2 routine may carry `command` steps instead of poses, and
// the simulator writes route 22 that way (static/skills-route-22.auton.json).
// The V5 queue refuses a routine whose command has no handler here, so every
// name route 22 uses is registered below. The dialect is documented at the top
// of main-skills-sim/robot-copy/static/skills_route.txt.
#if ACTIVE_ROBOT == 1
namespace route_command {

using Args = std::vector<std::string>;

// Route 22's settings.speed, used when a step does not name a speed.
constexpr double kDefaultSpeed = 60.0;
constexpr double kDriveTolerance = 0.3;    // inches
constexpr double kTurnTolerance = math::PI / 90.0;
constexpr double kGotoTolerance = 0.5;     // inches
constexpr int kDefaultTimeout = 10000;     // milliseconds
constexpr double kSeatBehind = 8.45;       // inches from the Goal axis to the centre
constexpr double kLoadCurrentMilliamps = 2500.0;
constexpr double kWallLimit = 3.0;         // inches
constexpr std::uint32_t kStallWindow = 80; // milliseconds

bool number(const Args& args, std::size_t index, double& value) {
    if (index >= args.size()) return false;
    const std::string& text = args[index];
    if (text.empty()) return false;
    char* end = nullptr;
    errno = 0;
    const double parsed = std::strtod(text.c_str(), &end);
    if (end == text.c_str() || *end != '\0' || errno == ERANGE ||
        !std::isfinite(parsed)) {
        return false;
    }
    value = parsed;
    return true;
}

double number_or(const Args& args, std::size_t index, double fallback) {
    double value = 0.0;
    return number(args, index, value) ? value : fallback;
}

bool has(const Args& args, const char* word) {
    return std::find(args.begin(), args.end(), word) != args.end();
}

math::angle<> heading_degrees(double degrees) {
    return math::normalize_angle(
        math::angle<math::AngleUnits::DEGREES>(degrees));
}

struct MoveArgs {
    double speed = kDefaultSpeed;
    double tolerance = kGotoTolerance;
    int timeout = kDefaultTimeout;
    bool backwards = false;
};

// Shared reader for `drive`, `turn`, `goto` and `onto`:
// [back] [SPEED] [within IN] [for MS]. Words such as left/right are ignored.
MoveArgs move_args(const Args& args, std::size_t first, double tolerance) {
    MoveArgs move;
    move.tolerance = tolerance;
    for (std::size_t i = first; i < args.size(); ++i) {
        const std::string& word = args[i];
        if (word == "back") {
            move.backwards = true;
        } else if (word == "within") {
            ++i;
            move.tolerance = number_or(args, i, move.tolerance);
        } else if (word == "for") {
            ++i;
            move.timeout = static_cast<int>(
                number_or(args, i, static_cast<double>(move.timeout)));
        } else {
            double value = 0.0;
            if (number(args, i, value)) move.speed = value;
        }
    }
    move.speed = math::clamp(move.speed, 0.0, 127.0);
    if (move.timeout <= 0) move.timeout = kDefaultTimeout;
    if (move.tolerance < 0.0) move.tolerance = 0.0;
    return move;
}

std::atomic<int> claw_moves{0};
std::atomic<int> lift_moves{0};

void run_in_background(const char* name, std::function<void()> move,
                       std::atomic<int>& active) {
    active.fetch_add(1);
    const pros::task_t task = pros::Task::create(
        [move, &active]() {
            move();
            active.fetch_sub(1);
        },
        name);
    if (task == nullptr) {
        active.fetch_sub(1);
        debug::log::error(std::string("Failed to start the ") + name +
                          " task.");
    }
}

void wait_for(std::atomic<int>& active) {
    while (active.load() > 0) pros::delay(10);
}

// start X Y HEADING: reset the odometry to the route's start pose.
void start(const Args& args) {
    if (odometry == nullptr) return;
    const double x = number_or(args, 0, 0.0);
    const double y = number_or(args, 1, 0.0);
    const double heading = number_or(args, 2, 0.0);
    odometry->reset_pose(math::fieldunit<>(x), math::fieldunit<>(y),
                         heading_degrees(heading));
    char message[debug::log::MAX_TEXT + 1];
    std::snprintf(message, sizeof(message),
                  "route start: x=%.2f y=%.2f heading=%.1f deg", x, y,
                  heading);
    debug::log::print(message);
}

// drive INCHES [SPEED] [for MS]
void drive(const Args& args) {
    if (drivetrain == nullptr) return;
    const MoveArgs move = move_args(args, 1, kDriveTolerance);
    drivetrain->lemlib_drive_fwd(math::fieldunit<>(number_or(args, 0, 0.0)),
                                 drive::DrivePower(move.speed),
                                 math::fieldunit<>(kDriveTolerance),
                                 move.timeout);
}

// turn HEADING [left|right] [SPEED] [for MS]
void turn(const Args& args) {
    if (drivetrain == nullptr) return;
    const MoveArgs move = move_args(args, 1, kTurnTolerance);
    drivetrain->lemlib_turn_to_heading(
        heading_degrees(number_or(args, 0, 0.0)), drive::DrivePower(move.speed),
        math::angle<>(kTurnTolerance), move.timeout);
}

// goto X Y [back] [SPEED] [within IN] [for MS]
void goto_point(const Args& args) {
    if (drivetrain == nullptr) return;
    const MoveArgs move = move_args(args, 2, kGotoTolerance);
    drivetrain->lemlib_drive_to_pt(
        math::Point(math::fieldunit<>(number_or(args, 0, 0.0)),
                    math::fieldunit<>(number_or(args, 1, 0.0))),
        drive::DrivePower(move.speed), math::fieldunit<>(move.tolerance),
        move.timeout, move.backwards);
}

// onto MAX_IN [SPEED] [for MS]: reverse until something stops the robot.
void onto(const Args& args) {
    if (drivetrain == nullptr || odometry == nullptr) return;
    const MoveArgs move = move_args(args, 1, 0.0);
    const double max_inches = std::max(0.0, number_or(args, 0, 8.0));
    const math::Point begin = odometry->position();
    const std::uint32_t start_ms = pros::millis();
    std::uint32_t progress_ms = start_ms;
    double travelled = 0.0;
    double last_travelled = -1.0;
    while (pros::millis() - start_ms <
           static_cast<std::uint32_t>(move.timeout)) {
        travelled = begin.distance_to(odometry->position()).get_value();
        if (travelled >= max_inches) break;
        if (travelled > last_travelled + 0.02) {
            last_travelled = travelled;
            progress_ms = pros::millis();
        } else if (pros::millis() - progress_ms > kStallWindow) {
            break;
        }
        drivetrain->drive_tank(drive::DrivePower(-move.speed), drive::DrivePower(0.0),
                               0.01);
        pros::delay(10);
    }
    drivetrain->stop(pros::E_MOTOR_BRAKE_HOLD);
}

// square HEADING: the bumpers are square to a wall, so only the heading is set.
void square(const Args& args) {
    if (odometry == nullptr) return;
    odometry->reset_heading(heading_degrees(number_or(args, 0, 0.0)));
}

// seat GX GY [BEHIND]: the robot backed onto the Goal at GX GY.
void seat(const Args& args) {
    if (odometry == nullptr) return;
    const double goal_x = number_or(args, 0, 0.0);
    const double goal_y = number_or(args, 1, 0.0);
    const double behind = number_or(args, 2, kSeatBehind);
    const double heading = odometry->heading().get_value();
    odometry->reset_pos(
        math::fieldunit<>(goal_x + behind * std::cos(heading)),
        math::fieldunit<>(goal_y + behind * std::sin(heading)));
}

// wall SIDE [LIMIT] [log]
void wall(const Args& args) {
    if (odometry == nullptr || args.empty()) return;
    const localization::DistanceSensor* sensor = nullptr;
    double mount = 0.0;
    if (args[0] == "front") {
        sensor = &distance_sensor_y_forward;
        mount = 0.0;
    } else if (args[0] == "back") {
        sensor = &distance_sensor_y_backward;
        mount = math::PI;
    } else if (args[0] == "left") {
        sensor = &distance_sensor_x_left;
        mount = math::PI / 2.0;
    } else if (args[0] == "right") {
        sensor = &distance_sensor_x_right;
        mount = 3.0 * math::PI / 2.0;
    } else {
        debug::log::warn("wall: unknown side " + args[0]);
        return;
    }
    double limit = kWallLimit;
    for (std::size_t i = 1; i < args.size(); ++i) {
        double value = 0.0;
        if (number(args, i, value)) {
            limit = std::fabs(value);
            break;
        }
    }
    const double millimetres = sensor->get_distance();
    if (!std::isfinite(millimetres)) {
        debug::log::warn("wall " + args[0] + ": no distance reading");
        return;
    }
    const double direction = odometry->heading().get_value() + mount;
    const double cosine = std::cos(direction);
    const double sine = std::sin(direction);
    const double reach = millimetres / 25.4;
    const math::Point position = odometry->position();
    const bool along_x = std::fabs(cosine) >= std::fabs(sine);
    const double wall_coordinate =
        along_x
            ? (cosine > 0.0 ? 1.0 : -1.0) *
                  localization::field_length.get_value() / 2.0
            : (sine > 0.0 ? 1.0 : -1.0) *
                  localization::field_width.get_value() / 2.0;
    const double measured =
        wall_coordinate -
        reach * std::fabs(along_x ? cosine : sine);
    const double correction =
        measured -
        (along_x ? position.x.get_value() : position.y.get_value());
    char message[debug::log::MAX_TEXT + 1];
    std::snprintf(message, sizeof(message),
                  "wall %s: %.2f in, x=%.2f y=%.2f, correction %.2f in%s",
                  args[0].c_str(), reach, position.x.get_value(),
                  position.y.get_value(), correction,
                  has(args, "log") ? " (log only)" : "");
    debug::log::print(message);
    if (std::fabs(correction) > limit) {
        debug::log::warn("wall correction ignored: larger than the limit");
        return;
    }
    if (has(args, "log")) return;
    if (along_x) {
        odometry->reset_pos(
            math::fieldunit<>(position.x.get_value() + correction),
            position.y);
    } else {
        odometry->reset_pos(
            position.x,
            math::fieldunit<>(position.y.get_value() + correction));
    }
}

// wait_load MAX [MIN]: wait for the load to reach the intake.
void wait_load(const Args& args) {
    const double max_ms =
        math::clamp(number_or(args, 0, 3600.0), 0.0, 15000.0);
    const double min_ms =
        math::clamp(number_or(args, 1, 0.0), 0.0, max_ms);
    const std::uint32_t start_ms = pros::millis();
    pros::delay(static_cast<std::uint32_t>(min_ms));
    while (pros::millis() - start_ms <
           static_cast<std::uint32_t>(max_ms)) {
        // A disconnected motor reports PROS_ERR, so ignore implausible
        // readings instead of treating them as a load.
        double current = 0.0;
        for (const double reading :
             {intake.current_draw(), roller.roller_current()}) {
            if (reading >= 0.0 && reading < 20000.0) {
                current = std::max(current, reading);
            }
        }
        if (current >= kLoadCurrentMilliamps) return;
        pros::delay(10);
    }
}

// intake in|out|stop
void intake_move(const Args& args) {
    if (args.empty()) return;
    if (args[0] == "in") intake.in();
    else if (args[0] == "out") intake.out();
    else if (args[0] == "stop") intake.stop();
}

// toggle [QUARTERS]: turn the flippers to the target color, using QUARTERS
// quarter-turns as the maximum budget. The colour is checked once more at rest
// before the handler returns, so the route only drives away on the right face.
void toggle(const Args& args) {
    const int quarters = static_cast<int>(number_or(args, 0, 4.0));
    const double budget =
        std::max(1, quarters) * robot::toggle_quarter_degrees;
    toggle_until_confirmed(budget);
}

// pickup stand: one press of the standing-pin macro the driver has on a button
// (controls.cpp, run_pickup_stand). Two presses pick a standing Pin up: the
// first raises the claw to its engagement angle and starts a gentle intake, the
// second drops the claw onto the Pin, runs the rollers in and puts the claw back
// at 90 degrees. The route presses it twice, with the reverse over the Pin
// between, so it uses the same state machine as the driver, not a copy of it.
void pickup(const Args& args) {
    if (!operator_controls.pickup_stand) return;
    if (!args.empty() && args[0] != "stand") return;
    static std::atomic<bool> never_cancelled{false};
    operator_controls.pickup_stand(never_cancelled);
}

// rollers in|out|stop|hold SPEED|release|out_for SPEED MS
void rollers(const Args& args) {
    if (args.empty()) return;
    if (args[0] == "in") roller.intake(100.0);
    else if (args[0] == "out") roller.outtake(100.0);
    else if (args[0] == "stop") roller.stopr();
    else if (args[0] == "hold") {
        roller.start_persistent_intake(number_or(args, 1, 30.0));
    } else if (args[0] == "release") {
        roller.stop_persistent_intake();
    } else if (args[0] == "out_for") {
        roller.outtake_for(
            number_or(args, 1, 127.0),
            static_cast<std::uint32_t>(number_or(args, 2, 100.0)));
    }
}

// claw DEGREES [nowait] | wait | up
void claw(const Args& args) {
    if (args.empty()) return;
    if (args[0] == "wait") {
        wait_for(claw_moves);
        return;
    }
    if (args[0] == "up") {
        run_in_background("claw raise", [] { roller.up(127.0); },
                          claw_moves);
        return;
    }
    double angle = 0.0;
    if (!number(args, 0, angle)) return;
    if (has(args, "nowait")) {
        run_in_background("claw move",
                          [angle] { roller.spin_to(127.0, angle); },
                          claw_moves);
    } else {
        wait_for(claw_moves);
        roller.spin_to(127.0, angle);
    }
}

// lift POSITION [nowait] | wait
void lift_move(const Args& args) {
    if (args.empty()) return;
    if (args[0] == "wait") {
        wait_for(lift_moves);
        return;
    }
    double position = 0.0;
    if (!number(args, 0, position)) return;
    const std::function<void()> move = [position] {
        if (position >= lift.pos()) {
            lift.up_to(position);
        } else {
            lift.down_to(position);
        }
    };
    if (has(args, "nowait")) {
        run_in_background("lift move", move, lift_moves);
    } else {
        wait_for(lift_moves);
        move();
    }
}

// load pin|cup|both: an instruction for the drive team, not the robot.
void load(const Args&) {}

// wait MS
void wait(const Args& args) {
    pros::delay(static_cast<std::uint32_t>(
        math::clamp(number_or(args, 0, 0.0), 0.0, 15000.0)));
}

}  // namespace route_command

void register_route_commands() {
    auton::AutonRoutine::register_command_action("start",
                                                 route_command::start);
    auton::AutonRoutine::register_command_action("drive",
                                                 route_command::drive);
    auton::AutonRoutine::register_command_action("turn",
                                                 route_command::turn);
    auton::AutonRoutine::register_command_action("goto",
                                                 route_command::goto_point);
    auton::AutonRoutine::register_command_action("onto",
                                                 route_command::onto);
    auton::AutonRoutine::register_command_action("square",
                                                 route_command::square);
    auton::AutonRoutine::register_command_action("seat",
                                                 route_command::seat);
    auton::AutonRoutine::register_command_action("wall",
                                                 route_command::wall);
    auton::AutonRoutine::register_command_action("wait_load",
                                                 route_command::wait_load);
    auton::AutonRoutine::register_command_action("intake",
                                                 route_command::intake_move);
    auton::AutonRoutine::register_command_action("toggle",
                                                 route_command::toggle);
    auton::AutonRoutine::register_command_action("pickup",
                                                 route_command::pickup);
    auton::AutonRoutine::register_command_action("rollers",
                                                 route_command::rollers);
    auton::AutonRoutine::register_command_action("claw",
                                                 route_command::claw);
    auton::AutonRoutine::register_command_action("lift",
                                                 route_command::lift_move);
    auton::AutonRoutine::register_command_action("load",
                                                 route_command::load);
    auton::AutonRoutine::register_command_action("wait",
                                                 route_command::wait);
}
#else
// Route 22 is written for robot one's intake, roller claw and lift. Robot two
// keeps its own routines; the commands are not registered, so a routine that
// uses them is reported as invalid instead of running with the wrong hardware.
void register_route_commands() {
    debug::log::warn(
        "Route 22 command handlers are only implemented for robot one.");
}
#endif


void odometry_task(void*) {
    while (true) {
        if (odometry != nullptr) {
            odometry->update();
        }
        pros::delay(10);
    }
}

#if ACTIVE_ROBOT == 1
void roller_update_task(void*) {
    while (true) {
        if (!pros::competition::is_disabled()) {
            roller.update();
        }
        pros::delay(10);
    }
}
#endif

void initialize() {
    if (operator_controller != nullptr) {
        return;
    }

    left_motors.set_side(hardware::MotorSide::LEFT);
    right_motors.set_side(hardware::MotorSide::RIGHT);

    inertial_sensor =
        new hardware::InertialSensor(inertial_port, inertial_mounting);
    if (!inertial_sensor->calibrated()) {
        debug::log::warn("Inertial sensor initialization failed.");
    }

    lemlib::Drivetrain lemlib_drivetrain(
        &left_motors, &right_motors, static_cast<float>(track_width),
        static_cast<float>(wheel_diameter), drive_motor_rpm, 2.0f);
    lemlib::ControllerSettings lemlib_linear_controller(
        10.0f, 0.0f, 3.0f, 0.0f, 1.0f, 50.0f, 3.0f, 200.0f, 0.0f);
    lemlib::ControllerSettings lemlib_angular_controller(
        3.0f, 0.0f, 20.0f, 0.0f, 1.0f, 50.0f, 3.0f, 200.0f, 0.0f);
#if ACTIVE_ROBOT == 1
    lemlib::OdomSensors lemlib_sensors(
        &lemlib_tracking_wheel, nullptr, nullptr, nullptr,
        &inertial_sensor->pros_sensor());
#else
    lemlib::OdomSensors lemlib_sensors(
        nullptr, nullptr, nullptr, nullptr, &inertial_sensor->pros_sensor());
#endif
    lemlib_chassis = new lemlib::Chassis(
        lemlib_drivetrain, lemlib_linear_controller,
        lemlib_angular_controller, lemlib_sensors);
    lemlib_chassis->calibrate(true);

    localization::OdometryConfig odometry_config;
    odometry_config.wheel_radius = wheel_radius;
    odometry_config.wheel_base = wheel_base;
    odometry_config.start_heading = localization::start_heading;
    odometry_config.distance_sensors = {{
        distance_sensor_y_forward,
        distance_sensor_y_backward,
        distance_sensor_x_left,
        distance_sensor_x_right,
    }};
    odometry_config.use_distance_sensors = use_distance_sensors;
#if ACTIVE_ROBOT == 1
    odometry_config.encoder_distance_sigma = 1.0;
    odometry_config.tracking_wheel_sigma = 0.002;
    odometry = new localization::Odometry(
        left_motors, right_motors, *inertial_sensor, tracking_wheel,
        localization::LocalizationMode::GAUSSIAN_MIXTURE_MODEL,
        math::Point(localization::start_position_x,
                    localization::start_position_y),
        odometry_config);
#else
    odometry = new localization::Odometry(
        left_motors, right_motors, *inertial_sensor,
        localization::LocalizationMode::KALMAN_FILTER,
        math::Point(localization::start_position_x,
                    localization::start_position_y),
        odometry_config);
#endif

    drivetrain = new drive::Drivetrain(*odometry, left_motors, right_motors,
                                       *lemlib_chassis);
    register_designer_actions();
    register_route_commands();
    
    
#if !DISTANCE_SENSOR_CALIBRATION_MODE
#if ACTIVE_ROBOT == 1
    auton::AutonRoutine toggle{
        [] { toggle_until_target_color(); },
};

    auton::AutonRoutine blank_routine{};
    auton::AutonRoutine full_points_routine{
        [] { drivetrain->lemlib_drive_fwd(-10); },
#if quadrant == 1
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits
                 ::DEGREES>(-80)); },
#else
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits
                 ::DEGREES>(80)); },
#endif
        [] { roller.intake(); },
        [] { roller.start_persistent_intake(30); },
        [] { roller.up_async(); },
        [] { drivetrain->lemlib_drive_fwd(-15); },
        [] { pros::delay(100); },
        [] { roller.stop_persistent_intake(); },
        [] { roller.outtake_for(127, 100); },
        [] { pros::delay(200); },
        [] { roller.spin_to(127, 118); },
        [] { drivetrain->lemlib_drive_fwd(14.5); },
        [] { pros::delay(100); },
#if quadrant == 1
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(316.5)); },
#else
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(360 - 316.5)); },
#endif
        [] { pros::delay(100); },
        [] { roller.start_persistent_intake(127); },
        [] { drivetrain->lemlib_drive_fwd(-26); },
        [] {pros::delay(100); },
#if quadrant == 1
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(316.5)); },
#else
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(360 - 316.5)); },
#endif

        [] { pros::delay(250); },
        [] { roller.spin_to(127, 62.5); },
        [] { roller.intake(); },
        [] { roller.up_async(); },
        [] { lift.up_to(330); },
        [] { drivetrain->lemlib_drive_fwd(12); },
        [] { pros::delay(50); },
#if quadrant == 1
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(255)); },
#else
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(360 - 255)); },
#endif
        [] { pros::delay(50); },
        [] { drivetrain->lemlib_drive_fwd(-14); },
        [] { lift.down_to(200); },
                [] { roller.stop_persistent_intake(); },
        [] { roller.outtake(); },
        [] { lift.up_to(420); },
        /*
        [] { drivetrain->lemlib_drive_fwd(10); },
        [] { lift.down_to(0); },
        [] { roller.spin_to(127, 118); },
        [] { pros::delay(100); },
        // First turn to last pin
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(282)); },
        [] { pros::delay(100); },
        [] { roller.start_persistent_intake(127); },
        [] { drivetrain->lemlib_drive_fwd(-22); },
        [] { pros::delay(250); },
        [] { roller.spin_to(127, 62.5); },
        [] { roller.intake(); },
        [] { roller.up_async(); },
        [] { lift.up_to(600); },
        // Change heading
        [] { drivetrain->lemlib_turn_to_heading(math::angle<math::AngleUnits::DEGREES>(242));},
        // change distance
        [] { drivetrain->lemlib_drive_fwd(-10); },
        [] { lift.down_to(450); },
        [] { roller.outtake_for(127, 250); },
        [] { lift.up_to(650); }
        */
    };

    auton::AutonRoutine skills_routine{
        [] { drivetrain->lemlib_drive_fwd(-10); },
#if quadrant == 1
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits
                 ::DEGREES>(-80)); },
#else
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits
                 ::DEGREES>(80)); },       
#endif    
        [] { roller.intake(); },
        [] { roller.start_persistent_intake(30); },
        [] { roller.up_async(); },
        [] { drivetrain->lemlib_drive_fwd(-15); },
        [] { pros::delay(100); },
        [] { roller.stop_persistent_intake(); },
        [] { roller.outtake_for(127, 100); },
        [] { pros::delay(200); },
        [] { roller.spin_to(127, 118); },
        [] { drivetrain->lemlib_drive_fwd(14); },
        [] { pros::delay(100); },
#if quadrant == 1
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(316.5)); },
#else
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(360 - 316.5)); },
#endif
        [] { pros::delay(100); },
        [] { roller.start_persistent_intake(127); },
        [] { drivetrain->lemlib_drive_fwd(-27); },
        [] {pros::delay(100); },
#if quadrant == 1
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(320)); },
#else
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(360 - 320)); },
#endif
        [] { pros::delay(250); },
        [] { roller.spin_to(127, 62.5); },
        [] { roller.intake(); },
        [] { roller.up_async(); },
        [] { lift.up_to(380); },
        [] { drivetrain->lemlib_drive_fwd(12); },
        [] { pros::delay(50); },
#if quadrant == 1
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(255)); },
#else
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(360 - 255)); },
#endif
        [] { pros::delay(50); },
        [] { drivetrain->lemlib_drive_fwd(-14); },
        [] { lift.down_to(200); },
                [] { roller.stop_persistent_intake(); },
        [] { roller.outtake(); },
        [] { lift.up_to(420); },
        [] { drivetrain->lemlib_drive_fwd(25); }
    };

    auton::AutonRoutine single_point_routine{
        [] { drivetrain->lemlib_drive_fwd(-10); },
#if quadrant == 1
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits
                 ::DEGREES>(-80)); },
#else
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits
                 ::DEGREES>(80)); },
#endif
        [] { roller.intake(); },
        [] { roller.start_persistent_intake(30); },
        [] { roller.up_async(); },
        [] { drivetrain->lemlib_drive_fwd(-17); },
        [] { pros::delay(100); },
        [] { roller.stop_persistent_intake(); },
        [] { roller.outtake_for(127, 100); },
        [] { pros::delay(100); },
        [] { drivetrain->lemlib_drive_fwd(10); }
    };

    auton::AutonRoutine drive_turn_routine{
        [] { drivetrain->lemlib_drive_fwd(10); },
        [] { drivetrain->lemlib_turn_to_heading(
                 math::angle<math::AngleUnits::DEGREES>(90)); },
    };

    auton::AutonRoutine routine;
    switch (robot_one_routine_number) {
        case 1:
            routine = full_points_routine;
            break;
        case 2:
            routine = auton::AutonRoutine::from_path_text(
                std::string(
                    reinterpret_cast<const char*>(
                        current_single_point_auton_txt.buf),
                    current_single_point_auton_txt.size));
            break;
        case 3:
            routine = auton::AutonRoutine::from_path_text(
                std::string(
                    reinterpret_cast<const char*>(
                        current_skills_auton_txt.buf),
                    current_skills_auton_txt.size));
            break;
        case 4:
            routine = toggle;
            break;
        case 5:
            routine = auton::AutonRoutine::from_path_text(
                std::string(
                    reinterpret_cast<const char*>(
                        skills_route_22_auton_json.buf),
                    skills_route_22_auton_json.size));
            break;
        case 6:
            routine = auton::AutonRoutine::from_path_text(
                std::string(
                    reinterpret_cast<const char*>(
                        override_skills_auton_json.buf),
                    override_skills_auton_json.size));
            break;
        case 7:
            routine = drive_turn_routine;
            break;
        case 8:
            routine = toggle;
            break;
        case 9:
            routine = auton::AutonRoutine::from_path_text(
                std::string(
                    reinterpret_cast<const char*>(
                        route_22_edited_auton_json.buf),
                    route_22_edited_auton_json.size));
            break;
        case 10:
            routine = auton::AutonRoutine::from_path_text(
                std::string(
                    reinterpret_cast<const char*>(
                        single_pin_routine_auton_json.buf),
                    single_pin_routine_auton_json.size));
            break;
        case 11:
            routine = auton::AutonRoutine::from_path_text(
                std::string(
                    reinterpret_cast<const char*>(
                        single_pin_routine_reflected_auton_json.buf),
                    single_pin_routine_reflected_auton_json.size));
            break;
        case 12:
            routine = auton::AutonRoutine::from_path_text(
                std::string(
                    reinterpret_cast<const char*>(
                        two_pin_routine_auton_json.buf),
                    two_pin_routine_auton_json.size));
            break;
        case 13:
            routine = auton::AutonRoutine::from_path_text(
                    std::string(
                        reinterpret_cast<const char*>(
                            edited_22_auton_json.buf),
                        edited_22_auton_json.size));
            break;
        default:
            routine = blank_routine;
            break;
    }
#else
    auton::AutonRoutine diddler_toggle{
        [] {
            drivetrain->lemlib_drive_fwd(-3);
            drivetrain->lemlib_drive_fwd(5);
            drivetrain->lemlib_drive_fwd(-3);
            drivetrain->lemlib_drive_fwd(5);
            drivetrain->lemlib_drive_fwd(-5);
        },
    };

    auton::AutonRoutine routine = diddler_toggle;
#endif
    auton_queue = new auton::AutonQueue(routine);
    debug::log::print(use_lemlib_autonomous
                          ? "LemLib autonomous routine selected."
                          : "Custom autonomous routine selected.");
#endif

    configure_operator_controls();

    master = new pros::Controller(pros::E_CONTROLLER_MASTER);
    operator_controller =
        new controller::Controller(*master, *drivetrain, deadzone);
    robot::bind_active_robot_controls(*operator_controller, operator_controls);
    // The robot's state for Main Skills Sim (include/robot/sim_link.hpp).
    sim_link::start(*drivetrain, *master, "team");

    const pros::task_t odometry_task_handle = pros::Task::create(
        []() { odometry_task(nullptr); }, "Odometry");
    if (odometry_task_handle == nullptr) {
        debug::log::error("Failed to start the odometry task.");
    }

#if ACTIVE_ROBOT == 1
    const pros::task_t roller_task_handle = pros::Task::create(
        []() { roller_update_task(nullptr); }, "Roller update");
    if (roller_task_handle == nullptr) {
        debug::log::error("Failed to start the roller update task.");
    }

    for (std::uint8_t port = 1; port <= 21; ++port) {
        if (pros::Device::get_plugged_type(port) ==
            pros::DeviceType::optical) {
            debug::log::print("Optical sensor detected on port " +
                              std::to_string(port));
        }
    }
#endif

    debug_screen = new debug::Screen(*odometry);

    debug::log::print("Robot initialized.");
}

void disabled() {
    if (operator_controller != nullptr) {
        operator_controller->set_frozen(true);
    }
    if (drivetrain != nullptr) {
        drivetrain->stop();
    }
}

void competition_initialize() {}

void autonomous() {
    if (operator_controller == nullptr) {
        initialize();
    }

#if DISTANCE_SENSOR_CALIBRATION_MODE
    if (drivetrain != nullptr) {
        drivetrain->stop();
    }
    if (operator_controller != nullptr) {
        operator_controller->set_frozen(true);
    }
    debug::log::print(
        "Calibration mode is for Driver Control; normal autonomous is "
        "disabled in this build.");
#else
    if (operator_controller != nullptr) {
        operator_controller->set_frozen(true);
    }
    if (drivetrain != nullptr) {
        drivetrain->stop();
    }
    if (drivetrain == nullptr) {
        debug::log::error("Autonomous setup is incomplete.");
        return;
    }
    if (auton_queue == nullptr) {
        debug::log::error("Autonomous routine was not initialized.");
        return;
    }
    if (!auton_queue->valid()) {
        const std::string& configuration_error =
            auton_queue->configuration_error();
        std::string error_message = configuration_error;
        if (error_message.empty()) {
            const path::ParseError& parse_error = auton_queue->parse_error();
            error_message = parse_error.message.empty()
                                ? "Autonomous routine is invalid."
                                : parse_error.message;
            if (parse_error.line > 0) {
                error_message +=
                    " (line " + std::to_string(parse_error.line) + ")";
            }
        }
        debug::log::error(error_message);
        return;
    }
    debug::log::print("Autonomous routine started: " +
                      std::to_string(auton_queue->size()) + " queued steps.");
    const std::size_t executed_steps = auton_queue->run_all(*drivetrain);
    debug::log::print("Autonomous routine completed: " +
                      std::to_string(executed_steps) + " steps.");
#endif
}

void opcontrol() {
    if (operator_controller == nullptr) {
        initialize();
    }

    operator_controller->set_frozen(false);

    while (true) {
        operator_controller->poll();
        pros::delay(10);
    }
}
