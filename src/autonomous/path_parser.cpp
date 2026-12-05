#include "path_parser.hpp"
#include "mathlib/mathlib.hpp"

#include <algorithm>
#include <cerrno>
#include <cmath>
#include <cstdlib>
#include <fstream>
#include <iomanip>
#include <sstream>

#include "liblvgl/libs/thorvg/rapidjson/document.h"

namespace path {

namespace {

const double kDuplicateDistanceSquared = 1e-18;

std::string trim(const std::string& value) {
    const std::string::size_type first = value.find_first_not_of(" \t\r\n");
    if (first == std::string::npos) return std::string();
    const std::string::size_type last = value.find_last_not_of(" \t\r\n");
    return value.substr(first, last - first + 1);
}

bool parse_double(const std::string& field, double& result,
                  bool& non_finite) {
    const std::string cleaned = trim(field);
    if (cleaned.empty()) return false;

    char* end = 0;
    errno = 0;
    const double value = std::strtod(cleaned.c_str(), &end);
    if (end == cleaned.c_str() || *end != '\0' || errno == ERANGE) {
        return false;
    }

    if (!std::isfinite(value)) {
        non_finite = true;
        return false;
    }

    result = value;
    return true;
}

double normalize_heading(double heading) {
    heading = std::fmod(heading, 360.0);
    if (heading < 0.0) heading += 360.0;
    // Avoid a negative zero in logs and output.
    if (heading == 0.0) heading = 0.0;
    return heading;
}

// PATH.JERRYIO convention: 0 degrees points +Y/north, 90 points +X/east.
// Thus heading is atan2(dx, dy), not atan2(dy, dx).
math::angle<math::AngleUnits::DEGREES> heading_between(
    const PathPoint& from, const PathPoint& to) {
    const double dx = to.x.get_value() - from.x.get_value();
    const double dy = to.y.get_value() - from.y.get_value();
    return normalize_heading(std::atan2(dx, dy) * 180.0 / math::PI);
}

bool same_position(const PathPoint& a, const PathPoint& b) {
    const double dx = a.x.get_value() - b.x.get_value();
    const double dy = a.y.get_value() - b.y.get_value();
    return dx * dx + dy * dy <= kDuplicateDistanceSquared;
}

bool parse_point_line(const std::string& line,
                      PathPoint& point,
                      ParseErrorCode& code,
                      std::string& message) {
    std::vector<std::string> fields;
    std::string field;
    std::stringstream stream(line);

    while (std::getline(stream, field, ',')) fields.push_back(trim(field));

    if (!line.empty() && line[line.size() - 1] == ',') {
        code = ParseErrorCode::InvalidFieldCount;
        message = "Point has an empty trailing field.";
        return false;
    }

    if (fields.size() != 3 && fields.size() != 4) {
        code = ParseErrorCode::InvalidFieldCount;
        message = "Expected x,y,speed or x,y,speed,heading.";
        return false;
    }

    double values[4] = {0.0, 0.0, 0.0, 0.0};
    for (std::size_t i = 0; i < fields.size(); ++i) {
        bool non_finite = false;
        if (!parse_double(fields[i], values[i], non_finite)) {
            code = non_finite ? ParseErrorCode::NonFiniteNumber
                              : ParseErrorCode::InvalidNumber;
            message = non_finite
                ? "Point contains a non-finite numeric value."
                : "Point contains an invalid numeric field.";
            return false;
        }
    }

    point.x = math::fieldunit<>(values[0]);
    point.y = math::fieldunit<>(values[1]);
    point.speed =
        math::powerunit<math::PowerUnits::RAW_VOLTAGE>(values[2]);
    point.heading_was_explicit = (fields.size() == 4);
    point.heading = math::angle<math::AngleUnits::DEGREES>(
        point.heading_was_explicit ? normalize_heading(values[3]) : 0.0);

    if (point.speed.get_value() < 0.0) {
        code = ParseErrorCode::InvalidNumber;
        message = "Speed cannot be negative.";
        return false;
    }
    return true;
}

// Assign each missing heading from the nearest distinct point in the forward
// direction. At the end of a path, use the nearest distinct point behind it.
// This handles duplicate/stop points without producing atan2(0, 0).
void infer_headings(std::vector<PathPoint>& points,
                    math::angle<math::AngleUnits::DEGREES>
                        single_point_heading) {
    if (points.empty()) return;
    const double fallback_heading = single_point_heading.get_value();

    if (points.size() == 1) {
        if (!points[0].heading_was_explicit) {
            points[0].heading =
                normalize_heading(fallback_heading);
        }
        return;
    }

    for (std::size_t i = 0; i < points.size(); ++i) {
        if (points[i].heading_was_explicit) continue;

        bool found = false;
        double heading = 0.0;

        // Prefer the direction of travel toward the next distinct point.
        for (std::size_t j = i + 1; j < points.size(); ++j) {
            if (!same_position(points[i], points[j])) {
                heading = heading_between(points[i], points[j]);
                found = true;
                break;
            }
        }

        // At a terminal point or within a repeated-position run, look backward.
        if (!found) {
            for (std::size_t j = i; j > 0; --j) {
                if (!same_position(points[i], points[j - 1])) {
                    heading = heading_between(points[j - 1], points[i]);
                    found = true;
                    break;
                }
            }
        }

        // All points may occupy the same position; no geometric heading exists.
        points[i].heading = math::angle<math::AngleUnits::DEGREES>(
            found ? heading : normalize_heading(fallback_heading));
    }
}

std::size_t line_at_offset(const std::string& text, std::size_t offset) {
    std::size_t line = 1;
    for (std::size_t i = 0; i < offset && i < text.size(); ++i) {
        if (text[i] == '\n') ++line;
    }
    return line;
}

bool json_number(const rapidjson::Value& object, const char* key,
                 double& value, bool required = true) {
    if (!object.HasMember(key)) return !required;
    const rapidjson::Value& field = object[key];
    if (!field.IsNumber()) return false;
    value = field.GetDouble();
    return std::isfinite(value);
}

bool json_string(const rapidjson::Value& object, const char* key,
                 std::string& value, bool required = true) {
    if (!object.HasMember(key)) return !required;
    const rapidjson::Value& field = object[key];
    if (!field.IsString()) return false;
    value.assign(field.GetString(), field.GetStringLength());
    return true;
}

std::string json_scalar_to_string(const rapidjson::Value& value) {
    if (value.IsString()) {
        return std::string(value.GetString(), value.GetStringLength());
    }
    if (value.IsBool()) return value.GetBool() ? "true" : "false";
    std::ostringstream stream;
    stream << std::setprecision(15) << value.GetDouble();
    return stream.str();
}

bool parse_versioned_json(const std::string& text, ParsedPath& parsed,
                          ParseErrorCode& code, std::size_t& error_line,
                          std::string& message) {
    std::string json_text = text;
    if (json_text.size() >= 3 &&
        static_cast<unsigned char>(json_text[0]) == 0xEF &&
        static_cast<unsigned char>(json_text[1]) == 0xBB &&
        static_cast<unsigned char>(json_text[2]) == 0xBF) {
        json_text.erase(0, 3);
    }
    rapidjson::Document document;
    document.Parse(json_text.c_str());
    if (document.HasParseError()) {
        code = ParseErrorCode::InvalidRoutine;
        error_line = line_at_offset(json_text, document.GetErrorOffset());
        message = "Invalid autonomous JSON.";
        return false;
    }
    if (!document.IsObject()) {
        code = ParseErrorCode::InvalidRoutine;
        message = "Autonomous JSON must be an object.";
        return false;
    }

    std::string format;
    if (!json_string(document, "format", format) || format != "batman.auton") {
        code = ParseErrorCode::InvalidRoutine;
        message = "Expected format \"batman.auton\".";
        return false;
    }
    if (!document.HasMember("version") || !document["version"].IsInt() ||
        document["version"].GetInt() != 2) {
        code = ParseErrorCode::UnsupportedVersion;
        message = "Unsupported autonomous JSON version; expected version 2.";
        return false;
    }

    ParsedPath result;
    result.is_versioned_json = true;
    if (!json_string(document, "name", result.name, false)) {
        code = ParseErrorCode::InvalidRoutine;
        message = "Routine name must be a string.";
        return false;
    }
    if (document.HasMember("mode")) {
        if (!json_string(document, "mode", result.mode)) {
            code = ParseErrorCode::InvalidRoutine;
            message = "Routine mode must be a string.";
            return false;
        }
    }
    if (result.mode != "GAME" && result.mode != "SKILLS") {
        code = ParseErrorCode::InvalidRoutine;
        message = "Routine mode must be GAME or SKILLS.";
        return false;
    }

    if (document.HasMember("settings")) {
        const rapidjson::Value& settings = document["settings"];
        if (!settings.IsObject()) {
            code = ParseErrorCode::InvalidRoutine;
            message = "Routine settings must be an object.";
            return false;
        }
        if (settings.HasMember("route") &&
            !json_string(settings, "route", result.route)) {
            code = ParseErrorCode::InvalidRoutine;
            message = "Routine route must be a string.";
            return false;
        }
        if (result.route != "BOOMERANG" && result.route != "TURN_DRIVE_TURN") {
            code = ParseErrorCode::InvalidRoutine;
            message = "Routine route must be BOOMERANG or TURN_DRIVE_TURN.";
            return false;
        }
        if (settings.HasMember("backwards")) {
            if (!settings["backwards"].IsBool()) {
                code = ParseErrorCode::InvalidRoutine;
                message = "Routine setting \"backwards\" must be a boolean.";
                return false;
            }
            result.backwards = settings["backwards"].GetBool();
        }
        if (settings.HasMember("speed") &&
            (!json_number(settings, "speed", result.default_speed) ||
             result.default_speed < 1.0 || result.default_speed > 127.0)) {
            code = ParseErrorCode::InvalidRoutine;
            message = "Routine speed must be from 1 to 127.";
            return false;
        }
    }

    if (!document.HasMember("steps") || !document["steps"].IsArray() ||
        document["steps"].Empty()) {
        code = ParseErrorCode::InvalidRoutine;
        message = "Routine steps must be a non-empty array.";
        return false;
    }

    for (rapidjson::Value::ConstValueIterator it = document["steps"].Begin();
         it != document["steps"].End(); ++it) {
        const rapidjson::Value& source = *it;
        if (!source.IsObject()) {
            code = ParseErrorCode::InvalidRoutine;
            message = "Routine step must be an object.";
            return false;
        }
        std::string type;
        if (!json_string(source, "type", type)) {
            code = ParseErrorCode::InvalidRoutine;
            message = "Routine step requires a string type.";
            return false;
        }

        ParsedRoutineStep step;
        if (type == "pose") {
            double x = 0.0, y = 0.0, heading = 0.0;
            double speed = result.default_speed;
            if (!json_number(source, "x", x) ||
                !json_number(source, "y", y) ||
                !json_number(source, "headingDeg", heading) ||
                !json_number(source, "speed", speed, false) ||
                speed < 0.0 || speed > 127.0) {
                code = ParseErrorCode::InvalidRoutine;
                message = "Pose requires finite x, y, headingDeg, and speed from 0 to 127.";
                return false;
            }
            step.type = ParsedRoutineStep::Type::Pose;
            step.point.x = math::fieldunit<>(x);
            step.point.y = math::fieldunit<>(y);
            step.point.speed =
                math::powerunit<math::PowerUnits::RAW_VOLTAGE>(speed);
            step.point.heading = normalize_heading(90.0 - heading);
            step.point.heading_was_explicit = true;
            step.point_index = result.points.size();
            result.points.push_back(step.point);
        } else if (type == "action") {
            double point = static_cast<double>(result.points.size());
            if (source.HasMember("point") &&
                (!json_number(source, "point", point) ||
                 point < 0.0 || std::floor(point) != point ||
                 point != static_cast<double>(result.points.size()))) {
                code = ParseErrorCode::InvalidRoutine;
                message = "Action point must match the next path point.";
                return false;
            }
            step.type = ParsedRoutineStep::Type::Action;
            step.point_index = static_cast<std::size_t>(point);
            if (!json_string(source, "name", step.name) ||
                step.name.empty()) {
                code = ParseErrorCode::InvalidRoutine;
                message = "Action requires a non-empty name.";
                return false;
            }
            if (source.HasMember("values")) {
                if (!source["values"].IsArray()) {
                    code = ParseErrorCode::InvalidRoutine;
                    message = "Action values must be an array of numbers.";
                    return false;
                }
                for (rapidjson::Value::ConstValueIterator value =
                         source["values"].Begin();
                     value != source["values"].End(); ++value) {
                    if (!value->IsNumber() || !std::isfinite(value->GetDouble())) {
                        code = ParseErrorCode::InvalidRoutine;
                        message = "Action values must be finite numbers.";
                        return false;
                    }
                    step.values.push_back(value->GetDouble());
                }
            }
        } else if (type == "command") {
            step.type = ParsedRoutineStep::Type::Command;
            if (!json_string(source, "name", step.name) ||
                step.name.empty() || !source.HasMember("args") ||
                !source["args"].IsArray()) {
                code = ParseErrorCode::InvalidRoutine;
                message = "Command requires a non-empty name and an args array.";
                return false;
            }
            for (rapidjson::Value::ConstValueIterator arg =
                     source["args"].Begin();
                 arg != source["args"].End(); ++arg) {
                if (!arg->IsString() && !arg->IsNumber() && !arg->IsBool()) {
                    code = ParseErrorCode::InvalidRoutine;
                    message = "Command arguments must be strings, numbers, or booleans.";
                    return false;
                }
                if (arg->IsNumber() && !std::isfinite(arg->GetDouble())) {
                    code = ParseErrorCode::InvalidRoutine;
                    message = "Command arguments must be finite.";
                    return false;
                }
                step.args.push_back(json_scalar_to_string(*arg));
            }
        } else {
            code = ParseErrorCode::InvalidRoutine;
            message = "Unknown routine step type: " + type;
            return false;
        }
        result.steps.push_back(step);
    }

    if (result.points.empty() &&
        std::none_of(result.steps.begin(), result.steps.end(),
                     [](const ParsedRoutineStep& step) {
                         return step.type == ParsedRoutineStep::Type::Command;
                     })) {
        code = ParseErrorCode::NoPoints;
        message = "Routine contains no executable steps.";
        return false;
    }
    parsed = result;
    return true;
}

} // namespace

void JerryIOPathParser::set_error(ParseError* error,
                                  ParseErrorCode code,
                                  std::size_t line,
                                  const std::string& message) {
    if (error) {
        error->code = code;
        error->line = line;
        error->message = message;
    }
}

bool JerryIOPathParser::parse_text(const std::string& text,
                                   ParsedPath& output,
                                   ParseError* error,
                                   const ParseOptions& options) {
    ParsedPath parsed;
    if (error) *error = ParseError();

    if (!std::isfinite(options.single_point_heading.get_value())) {
        set_error(error, ParseErrorCode::InvalidOption, 0,
                  "single_point_heading must be finite.");
        return false;
    }

    const std::string::size_type first_character =
        text.find_first_not_of(" \t\r\n\357\273\277");
    if (first_character != std::string::npos && text[first_character] == '{') {
        ParseErrorCode code = ParseErrorCode::None;
        std::size_t error_line = 0;
        std::string message;
        if (!parse_versioned_json(text, parsed, code, error_line, message)) {
            set_error(error, code, error_line, message);
            return false;
        }
        output = parsed;
        return true;
    }

    std::istringstream input(text);
    std::string line;
    std::size_t line_number = 0;
    bool found_start = false;

    while (std::getline(input, line)) {
        ++line_number;
        const std::string cleaned = trim(line);

        if (!found_start) {
            const std::string marker = "#PATH-POINTS-START";
            const std::string::size_type marker_pos = cleaned.find(marker);
            if (marker_pos != std::string::npos) {
                found_start = true;
                parsed.name = trim(cleaned.substr(marker_pos + marker.size()));
                if (!parsed.name.empty() && parsed.name[0] == '#') {
                    parsed.name.clear();
                }
            }
            continue;
        }

        if (cleaned.empty()) continue;
        if (cleaned.find("#PATH.JERRYIO-DATA") == 0) break;
        if (cleaned[0] == '#') continue;

        PathPoint point;
        ParseErrorCode code = ParseErrorCode::None;
        std::string message;
        if (!parse_point_line(cleaned, point, code, message)) {
            set_error(error, code, line_number, message);
            return false;
        }
        parsed.points.push_back(point);
    }

    if (!found_start) {
        set_error(error, ParseErrorCode::MissingPointsStart, 0,
                  "Missing #PATH-POINTS-START marker.");
        return false;
    }

    if (parsed.points.empty()) {
        set_error(error, ParseErrorCode::NoPoints, 0,
                  "The point section contains no points.");
        return false;
    }

    infer_headings(parsed.points, options.single_point_heading);

    // Postcondition: every successfully parsed point has finite position,
    // speed, and a finite heading normalized to [0, 360).
    for (std::size_t i = 0; i < parsed.points.size(); ++i) {
        const PathPoint& p = parsed.points[i];
        if (!std::isfinite(p.x.get_value()) ||
            !std::isfinite(p.y.get_value()) ||
            !std::isfinite(p.speed.get_value()) ||
            !std::isfinite(p.heading.get_value())) {
            set_error(error, ParseErrorCode::NonFiniteNumber, 0,
                      "Internal validation failed: point contains non-finite data.");
            return false;
        }
    }

    output = parsed;
    return true;
}

bool JerryIOPathParser::parse_file(const std::string& filename,
                                   ParsedPath& output,
                                   ParseError* error,
                                   const ParseOptions& options) {
    std::ifstream file(filename.c_str(), std::ios::in | std::ios::binary);
    if (!file) {
        set_error(error, ParseErrorCode::MalformedPoint, 0,
                  "Could not open file: " + filename);
        return false;
    }

    std::ostringstream contents;
    contents << file.rdbuf();

    if (file.bad()) {
        set_error(error, ParseErrorCode::MalformedPoint, 0,
                  "Failed while reading file: " + filename);
        return false;
    }

    return parse_text(contents.str(), output, error, options);
}

} // namespace path
