#pragma once

#include "hardware/motor.hpp"

namespace robot {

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

  /** Current draw of the intake motor in milliamps. */
  double current_draw() const;

  /** Stop the intake. */
  void stop();

 private:
  hardware::Motor motor_;
};

}  // namespace robot
