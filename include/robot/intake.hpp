#pragma once

#include <cstdint>
#include <functional>

#include "hardware/motor.hpp"

namespace hardware {
class ColorSensor;
class RGB;
}  // namespace hardware

namespace robot {

/** Motor degrees the intake turns for one quarter-turn of the toggle. */
inline constexpr double toggle_quarter_degrees = 90.0 * 2.0;

/** Motor command (1-127) used for autonomous toggles. Lower is slower. */
inline constexpr double toggle_speed = 60.0;

/**
 * Quarter-turns the flippers spin for the fallback toggle when the color
 * sensor is not installed and no color reading can be confirmed. The fallback
 * move runs against this much less than the configured full-turn budget.
 */
inline constexpr int toggle_fallback_quarters = 2;

/** Single-motor intake with inward, outward, and stop commands. */
class Intake {
 public:
  explicit Intake(int motor_port);

  /** Run the intake inward at the requested motor command. */
  void in(double speed = 127.0);

  /** Run the intake outward at the requested motor command. */
  void out(double speed = 127.0);

  /** Use the intake to spin the toggle one quarter-turn. */
  void toggle();

  /**
   * Spin the flippers by a number of quarter-turns in one move.
   *
   * The route dialect writes `toggle 4` for one full turn; the robot turns
   * the flippers a quarter-turn per step, so four steps make the full turn.
   * A value below one is treated as one.
   */
  void toggle(int quarters);

  /**
   * Spin the flippers until the color sensor sees the target color.
   *
   * The motor runs continuously and the color is sampled every poll_ms, so
   * the flippers stop when the target appears instead of after a fixed
   * quarter-turn. After stopping, the color is checked again at rest; a
   * transient reading while moving therefore does not end the action. If the
   * at-rest check fails, the flippers resume until max_degrees is used up.
   *
   * keep_engaged, when set, is called on every poll. The caller uses it to
   * check a distance sensor and drive forward if the robot has drifted away
   * from the Toggle. It returns true when it drove; at most four such drives
   * are allowed per call so a missing Toggle cannot pull the robot away.
   *
   * @return true when the target color is present at rest.
   */
  bool toggle_to_color(const hardware::ColorSensor& sensor,
                       const hardware::RGB& target,
                       double speed = toggle_speed,
                       double max_degrees = 4.0 * toggle_quarter_degrees,
                       std::uint32_t poll_ms = 10,
                       int confirm_samples = 2,
                       const std::function<bool()>& keep_engaged = {});

  /** Current draw of the intake motor in milliamps. */
  double current_draw() const;

  /** Stop the intake. */
  void stop();

 private:
  hardware::Motor motor_;
};

}  // namespace robot
