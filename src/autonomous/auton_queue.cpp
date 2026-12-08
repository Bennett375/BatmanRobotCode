#include "autonomous/path_parser.hpp"
#include "autonomous/auton_queue.hpp"

#include <cmath>
#include <fstream>
#include <map>
#include <sstream>
#include <utility>

#include "drivetrain/drivetrain.hpp"
#include "localization/field_config.hpp"

namespace auton {

namespace {

std::map<std::string, ParameterizedAutonAction>& named_actions() {
    static std::map<std::string, ParameterizedAutonAction> actions;
    return actions;
}

std::map<std::string, StringAutonAction>& named_command_actions() {
    static std::map<std::string, StringAutonAction> actions;
    return actions;
}

struct DesignerDirectives {
    bool present = false;
    bool script_only = false;
    bool backwards = false;
    RouteStyle route_style = RouteStyle::BOOMERANG;
    struct Action {
        std::string name;
        std::vector<double> values;
    };
    std::multimap<std::size_t, Action> actions;
    std::vector<Action> script_actions;
};

// Lines deliberately live in comments, so a normal PATH.JERRYIO reader and
// the existing point parser both safely ignore them.
DesignerDirectives read_designer_directives(const std::string& text) {
    DesignerDirectives result;
    std::istringstream input(text);
    std::string line;
    while (std::getline(input, line)) {
        std::istringstream words(line);
        std::string marker;
        words >> marker;
        if (marker == "#AUTON-BACKWARDS") {
            result.present = true;
            int value = 0;
            words >> value;
            result.backwards = value != 0;
        } else if (marker == "#AUTON-ROUTE") {
            result.present = true;
            std::string value;
            words >> value;
            if (value == "TURN_DRIVE_TURN") {
                result.route_style = RouteStyle::TURN_DRIVE_TURN;
            }
        } else if (marker == "#AUTON-ACTION") {
            result.present = true;
            std::size_t point = 0;
            DesignerDirectives::Action action;
            if (words >> point >> action.name) {
                double value = 0.0;
                while (words >> value) action.values.push_back(value);
                result.actions.insert(std::make_pair(point, action));
            }
        } else if (marker == "#AUTON-SCRIPT") {
            result.present = true;
            result.script_only = true;
        } else if (marker == "#AUTON-COMMAND") {
            result.present = true;
            DesignerDirectives::Action action;
            if (words >> action.name) {
                double value = 0.0;
                while (words >> value) action.values.push_back(value);
                result.script_actions.push_back(action);
            }
        }
    }
    return result;
}

std::string read_text_file(const std::string& filename) {
    std::ifstream file(filename.c_str(), std::ios::binary);
    std::ostringstream contents;
    contents << file.rdbuf();
    return contents.str();
}

class ScopedLock {
 public:
    explicit ScopedLock(pros::Mutex& mutex) : mutex_(mutex) { mutex_.take(); }
    ~ScopedLock() { mutex_.give(); }

    ScopedLock(const ScopedLock&) = delete;
    ScopedLock& operator=(const ScopedLock&) = delete;

 private:
    pros::Mutex& mutex_;
};

// PATH.JERRYIO headings are degrees clockwise from +Y (north). Drivetrain
// poses use radians counterclockwise from +X (east), so north is pi/2.
math::angle<> pose_heading_from_path(
    math::angle<math::AngleUnits::DEGREES> path_heading_degrees) {
    return math::normalize_angle(
        math::angle<>(math::PI / 2.0 -
                      path_heading_degrees.get_value() * math::PI / 180.0));
}

math::powerunit<math::PowerUnits::RAW_VOLTAGE> command_speed_for(
    const path::PathPoint& point, const AutonQueueOptions& options) {
    const double speed =
        point.speed.get_value() > 0.0
            ? point.speed.get_value() * options.speed_scale
            : options.default_max_speed.get_value();
    return math::clamp(speed, 0.0, 127.0);
}

}  // namespace

AutonRoutine::AutonRoutine(std::string routine_path)
    : path(std::move(routine_path)) {}

AutonRoutine::AutonRoutine(std::vector<Action> routine_actions)
    : actions(std::move(routine_actions)) {}

AutonRoutine::AutonRoutine(std::initializer_list<Action> routine_actions)
    : actions(routine_actions) {}

AutonRoutine AutonRoutine::from_path_text(std::string routine_text) {
    AutonRoutine routine;
    routine.path_contents = std::move(routine_text);
    routine.path_is_text = true;
    return routine;
}

void AutonRoutine::register_named_action(const std::string& name,
                                         Action action) {
    if (name.empty() || !action) return;
    named_actions()[name] = [action](const std::vector<double>&) { action(); };
}

void AutonRoutine::register_parameterized_action(
    const std::string& name, ParameterizedAutonAction action) {
    if (name.empty() || !action) return;
    named_actions()[name] = std::move(action);
}

void AutonRoutine::register_command_action(const std::string& name,
                                           StringAutonAction action) {
    if (name.empty() || !action) return;
    named_command_actions()[name] = std::move(action);
}

AutonRoutine& AutonRoutine::set_backwards(bool backwards) {
    options.backwards = backwards;
    for (std::vector<std::shared_ptr<const AutonRoutine>>::iterator it =
             concatenated_routines.begin();
         it != concatenated_routines.end(); ++it) {
        if (!*it) continue;

        AutonRoutine part = **it;
        part.set_backwards(backwards);
        *it = std::make_shared<const AutonRoutine>(std::move(part));
    }
    return *this;
}

AutonRoutine& AutonRoutine::operator+=(const AutonRoutine& other) {
    concatenated_routines.push_back(
        std::make_shared<const AutonRoutine>(other));
    return *this;
}

AutonRoutine operator+(AutonRoutine first, const AutonRoutine& second) {
    first += second;
    return first;
}

void DriveToPoseCall::drive_to_pose(drive::Drivetrain& drivetrain) const {
    if (route_style == RouteStyle::TURN_DRIVE_TURN) {
        const math::Point current = drivetrain.odometry().position();
        math::angle<> travel_heading = current.angle_to(pose.position);
        if (backwards) {
            travel_heading = math::normalize_angle(
                math::angle<>(travel_heading.get_value() + math::PI));
        }
        drivetrain.lemlib_turn_to_heading(travel_heading, max_speed,
                                          heading_tolerance, timeout);
        drivetrain.lemlib_drive_to_pt(pose.position, max_speed,
                                      position_tolerance, timeout, backwards);
        drivetrain.lemlib_turn_to_heading(pose.heading, max_speed,
                                          heading_tolerance, timeout);
        return;
    }
    if (motion_backend == MotionBackend::LEMLIB) {
        drivetrain.lemlib_move_to_pose(
            pose, timeout, max_speed, dlead, position_tolerance, backwards,
            speed_override);
        return;
    }

    drivetrain.move_to_pose(pose, dlead, position_tolerance,
                            heading_tolerance, close_distance, timeout,
                            stall_timeout, max_speed, backwards,
                            speed_override);
}

AutonStep::AutonStep(const DriveToPoseCall& call)
    : type(Type::DriveToPose), drive(call) {}

AutonStep::AutonStep(AutonAction routine_action)
    : type(Type::Action), action(std::move(routine_action)) {}

void AutonStep::execute(drive::Drivetrain& drivetrain) const {
    if (type == Type::Action) {
        if (action) action();
        return;
    }

    drive.drive_to_pose(drivetrain);
}

AutonQueue::AutonQueue(const AutonRoutine& routine) : name_(routine.name) {
    bool loaded = false;

    std::function<bool(const AutonRoutine&)> append_routine;
    append_routine = [&](const AutonRoutine& part) {
        path::ParsedPath parsed;
        DesignerDirectives directives;
        if (part.path_is_text || !part.path.empty()) {
            const std::string source = part.path_is_text
                ? part.path_contents : read_text_file(part.path);
            directives = read_designer_directives(source);
            const bool path_loaded =
                part.path_is_text
                    ? path::JerryIOPathParser::parse_text(
                          part.path_contents, parsed, &parse_error_,
                          part.parse_options)
                    : path::JerryIOPathParser::parse_file(
                          part.path, parsed, &parse_error_,
                          part.parse_options);
            if (!path_loaded) {
                return false;
            }

            // Rotate parsed motion steps according to the configured quadrant:
            // a quarter turn counter-clockwise per quadrant, (x, y) -> (-y, x),
            // the same turn as the start poses in field_config.hpp. The parser
            // hands headings over in the PATH.JERRYIO convention, clockwise from
            // +Y (pose_heading_from_path converts them later), so a
            // counter-clockwise quarter turn takes 90 degrees OFF them.
            if (parsed.is_versioned_json) {
                int rotations = (quadrant - 1) % 4;
                if (rotations < 0) rotations += 4;
                for (path::ParsedRoutineStep& step : parsed.steps) {
                    if (step.type != path::ParsedRoutineStep::Type::Pose) continue;
                    double x = step.point.x.get_value();
                    double y = step.point.y.get_value();
                    double heading = step.point.heading.get_value();
                    for (int i = 0; i < rotations; ++i) {
                        const double next_x = -y;
                        const double next_y = x;
                        x = next_x;
                        y = next_y;
                        heading -= 90.0;
                    }
                    step.point.x = x;
                    step.point.y = y;
                    step.point.heading = math::normalize_angle(
                        math::angle<math::AngleUnits::DEGREES>(heading));
                }
            } else {
                int rotations = (quadrant - 1) % 4;
                if (rotations < 0) rotations += 4;
                for (path::PathPoint& point : parsed.points) {
                    double x = point.x.get_value();
                    double y = point.y.get_value();
                    double heading = point.heading.get_value();
                    for (int i = 0; i < rotations; ++i) {
                        const double next_x = -y;
                        const double next_y = x;
                        x = next_x;
                        y = next_y;
                        heading -= 90.0;
                    }
                    point.x = x;
                    point.y = y;
                    point.heading = math::normalize_angle(
                        math::angle<math::AngleUnits::DEGREES>(heading));
                }
            }

            if (name_.empty()) name_ = parsed.name;
        }

        for (std::vector<AutonActionAtPathPosition>::const_iterator it =
                 part.actions_at_path_positions.begin();
             it != part.actions_at_path_positions.end(); ++it) {
            if (it->action && it->point_index > parsed.points.size()) {
                configuration_error_ =
                    "Autonomous action path position is out of range.";
                return false;
            }
        }

        if (parsed.is_versioned_json) {
            AutonQueueOptions json_options = part.options;
            json_options.default_max_speed = parsed.default_speed;
            json_options.backwards = parsed.backwards;
            json_options.motion_backend = MotionBackend::LEMLIB;
            json_options.route_style = parsed.route == "TURN_DRIVE_TURN"
                ? RouteStyle::TURN_DRIVE_TURN : RouteStyle::BOOMERANG;

            const auto append_position_actions =
                [&](std::size_t point_index) {
                    for (std::vector<AutonActionAtPathPosition>::const_iterator
                             it = part.actions_at_path_positions.begin();
                         it != part.actions_at_path_positions.end(); ++it) {
                        if (!it->action || it->point_index != point_index) continue;
                        queue_.push_back(AutonStep(it->action));
                        loaded = true;
                    }
                };
            for (const path::ParsedRoutineStep& step : parsed.steps) {
                if (step.type == path::ParsedRoutineStep::Type::Pose) {
                    append_position_actions(step.point_index);
                }
                if (step.type == path::ParsedRoutineStep::Type::Action) {
                    const std::map<std::string, ParameterizedAutonAction>::const_iterator
                        registered = named_actions().find(step.name);
                    if (registered == named_actions().end()) {
                        configuration_error_ =
                            "Unknown autonomous action: " + step.name;
                        return false;
                    }
                    const ParameterizedAutonAction function = registered->second;
                    const std::vector<double> values = step.values;
                    queue_.push_back(
                        AutonStep([function, values] { function(values); }));
                    loaded = true;
                    continue;
                }
                if (step.type == path::ParsedRoutineStep::Type::Command) {
                    const std::map<std::string, StringAutonAction>::const_iterator
                        registered = named_command_actions().find(step.name);
                    if (registered == named_command_actions().end()) {
                        configuration_error_ =
                            "Unsupported autonomous command: " + step.name;
                        return false;
                    }
                    const StringAutonAction function = registered->second;
                    const std::vector<std::string> args = step.args;
                    queue_.push_back(
                        AutonStep([function, args] { function(args); }));
                    loaded = true;
                    continue;
                }

                DriveToPoseCall call;
                call.pose.position =
                    math::Point(step.point.x, step.point.y);
                call.pose.heading = pose_heading_from_path(step.point.heading);
                call.max_speed = command_speed_for(step.point, json_options);
                call.dlead = json_options.dlead;
                call.position_tolerance = json_options.position_tolerance;
                call.heading_tolerance = json_options.heading_tolerance;
                call.close_distance = json_options.close_distance;
                call.timeout = json_options.timeout;
                call.stall_timeout = json_options.stall_timeout;
                call.backwards = parsed.backwards;
                call.speed_override = -1.0;
                call.motion_backend = MotionBackend::LEMLIB;
                call.route_style = json_options.route_style;
                call.point_index = step.point_index;
                call.path_speed = step.point.speed;
                queue_.push_back(AutonStep(call));
                loaded = true;
            }
            append_position_actions(parsed.points.size());
        }

        if (directives.script_only) {
            for (std::vector<DesignerDirectives::Action>::const_iterator it =
                     directives.script_actions.begin();
                 it != directives.script_actions.end(); ++it) {
                std::map<std::string, ParameterizedAutonAction>::const_iterator registered =
                    named_actions().find(it->name);
                if (registered == named_actions().end()) {
                    configuration_error_ = "Unknown script command: " + it->name;
                    return false;
                }
                const ParameterizedAutonAction function = registered->second;
                const std::vector<double> values = it->values;
                queue_.push_back(AutonStep([function, values] { function(values); }));
                loaded = true;
            }
        }

        for (std::size_t i = 0; !parsed.is_versioned_json &&
                                !directives.script_only &&
                                i <= parsed.points.size(); ++i) {
            const std::pair<std::multimap<std::size_t, DesignerDirectives::Action>::const_iterator,
                            std::multimap<std::size_t, DesignerDirectives::Action>::const_iterator> named =
                directives.actions.equal_range(i);
            for (std::multimap<std::size_t, DesignerDirectives::Action>::const_iterator action = named.first;
                 action != named.second; ++action) {
                std::map<std::string, ParameterizedAutonAction>::const_iterator registered =
                    named_actions().find(action->second.name);
                if (registered == named_actions().end()) {
                    configuration_error_ = "Unknown designer action: " + action->second.name;
                    return false;
                }
                const ParameterizedAutonAction function = registered->second;
                const std::vector<double> values = action->second.values;
                queue_.push_back(AutonStep([function, values] { function(values); }));
                loaded = true;
            }
            for (std::vector<AutonActionAtPathPosition>::const_iterator it =
                     part.actions_at_path_positions.begin();
                 it != part.actions_at_path_positions.end(); ++it) {
                if (it->action && it->point_index == i) {
                    queue_.push_back(AutonStep(it->action));
                    loaded = true;
                }
            }

            if (i == parsed.points.size()) break;

            const path::PathPoint& point = parsed.points[i];

            DriveToPoseCall call;
            call.pose.position = math::Point(point.x, point.y);
            call.pose.heading = pose_heading_from_path(point.heading);
            call.max_speed = command_speed_for(point, part.options);
            call.dlead = part.options.dlead;
            call.position_tolerance = part.options.position_tolerance;
            call.heading_tolerance = part.options.heading_tolerance;
            call.close_distance = part.options.close_distance;
            call.timeout = part.options.timeout;
            call.stall_timeout = part.options.stall_timeout;
            call.backwards = directives.present
                ? directives.backwards : part.options.backwards;
            call.speed_override = -1.0;
            // Designer routes intentionally standardize on the more accurate
            // LemLib controllers. Hand-written AutonRoutine options remain
            // authoritative for ordinary PATH.JERRYIO files.
            call.motion_backend = directives.present
                ? MotionBackend::LEMLIB : part.options.motion_backend;
            call.route_style = directives.present
                ? directives.route_style : part.options.route_style;
            call.point_index = i;
            call.path_speed = point.speed;

            queue_.push_back(AutonStep(call));
            loaded = true;
        }

        for (std::vector<AutonAction>::const_iterator it = part.actions.begin();
             it != part.actions.end(); ++it) {
            if (!*it) continue;

            queue_.push_back(AutonStep(*it));
            loaded = true;
        }

        for (std::vector<std::shared_ptr<const AutonRoutine>>::const_iterator
                 it = part.concatenated_routines.begin();
             it != part.concatenated_routines.end(); ++it) {
            if (*it && !append_routine(**it)) return false;
        }

        return true;
    };

    if (!append_routine(routine)) {
        queue_.clear();
        return;
    }

    valid_ = loaded && !queue_.empty();
}

bool AutonQueue::valid() const { return valid_; }

const path::ParseError& AutonQueue::parse_error() const {
    return parse_error_;
}

const std::string& AutonQueue::configuration_error() const {
    return configuration_error_;
}

const std::string& AutonQueue::name() const { return name_; }

void AutonQueue::push(const DriveToPoseCall& call) {
    ScopedLock lock(mutex_);
    queue_.push_back(AutonStep(call));
}

void AutonQueue::push(AutonAction action) {
    if (!action) return;

    ScopedLock lock(mutex_);
    queue_.push_back(AutonStep(std::move(action)));
}

bool AutonQueue::try_pop(AutonStep& out) {
    ScopedLock lock(mutex_);
    if (queue_.empty()) return false;

    out = std::move(queue_.front());
    queue_.pop_front();
    return true;
}

bool AutonQueue::wait_pop(AutonStep& out, std::uint32_t timeout_ms) {
    const std::uint32_t start = pros::millis();

    for (;;) {
        if (try_pop(out)) return true;
        if (timeout_ms == 0) return false;

        const std::uint32_t elapsed = pros::millis() - start;
        if (elapsed >= timeout_ms) return false;

        pros::delay(1);
    }
}

bool AutonQueue::try_pop(DriveToPoseCall& out) {
    ScopedLock lock(mutex_);
    if (queue_.empty() ||
        queue_.front().type != AutonStep::Type::DriveToPose) {
        return false;
    }

    out = queue_.front().drive;
    queue_.pop_front();
    return true;
}

bool AutonQueue::wait_pop(DriveToPoseCall& out, std::uint32_t timeout_ms) {
    const std::uint32_t start = pros::millis();

    for (;;) {
        if (try_pop(out)) return true;
        if (timeout_ms == 0) return false;

        const std::uint32_t elapsed = pros::millis() - start;
        if (elapsed >= timeout_ms) return false;

        pros::delay(1);
    }
}

std::size_t AutonQueue::size() const {
    ScopedLock lock(mutex_);
    return queue_.size();
}

bool AutonQueue::empty() const {
    ScopedLock lock(mutex_);
    return queue_.empty();
}

void AutonQueue::clear() {
    ScopedLock lock(mutex_);
    queue_.clear();
}

bool AutonQueue::run_next(drive::Drivetrain& drivetrain) {
    AutonStep step;
    if (!try_pop(step)) return false;

    step.execute(drivetrain);
    return true;
}

std::size_t AutonQueue::run_all(drive::Drivetrain& drivetrain) {
    std::size_t executed = 0;
    while (run_next(drivetrain)) ++executed;
    return executed;
}

}  // namespace auton
