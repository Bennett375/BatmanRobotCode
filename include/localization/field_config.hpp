#pragma once

#include "mathlib/arithmetic/arithmetic.hpp"
#include "mathlib/units/angleunit.hpp"
#include "mathlib/units/coordinate.hpp"

#ifndef quadrant
#define quadrant 1
#endif

namespace localization {

/**
 * @brief Field geometry shared by the robot code and the desktop simulation.
 *
 * The field origin (0, 0) is the center of the field, so field coordinates
 * run from -field_length / 2 to +field_length / 2 along the x axis and from
 * -field_width / 2 to +field_width / 2 along the y axis. Everything that
 * reports or consumes a pose (odometry, the auton routines, the simulation
 * display) uses this frame.
 */
constexpr math::fieldunit<> field_length = 144.0;
constexpr math::fieldunit<> field_width = 144.0;

/**
 * @brief Starting pose of the robot in field coordinates.
 *
 * The robot starts against the +x edge of the field, level with the origin,
 * facing away from the center (+x direction).
 *
 * Headings are counter-clockwise radians in [0, 2*pi). The four quadrants are
 * the same pose rotated 90 degrees counter-clockwise, so both the position and
 * the heading advance by a quarter turn from one quadrant to the next.
 */
#if quadrant == 1
constexpr math::fieldunit<> start_position_x = -62.0;
constexpr math::fieldunit<> start_position_y = 0.0;
constexpr math::angle<> start_heading = math::PI;
#elif quadrant == 2
constexpr math::fieldunit<> start_position_x = 0.0;
constexpr math::fieldunit<> start_position_y = -72.0;
constexpr math::angle<> start_heading = 3.0 * math::PI / 2.0;
#elif quadrant == 3
constexpr math::fieldunit<> start_position_x = 72.0;
constexpr math::fieldunit<> start_position_y = 0.0;
constexpr math::angle<> start_heading = 0.0;
#elif quadrant == 4
constexpr math::fieldunit<> start_position_x = 0.0;
constexpr math::fieldunit<> start_position_y = 72.0;
constexpr math::angle<> start_heading = math::PI / 2.0;
#else
constexpr math::fieldunit<> start_position_x = -72.0;
constexpr math::fieldunit<> start_position_y = 0.0;
constexpr math::angle<> start_heading = math::PI;
#endif

}  // namespace localization