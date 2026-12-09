#include "robot/intake.hpp"

#include <algorithm>
#include <cmath>
#include <string>

#include "gui/log.hpp"
#include "hardware/color_sensor.hpp"
#include "pros/rtos.hpp"

namespace robot {

namespace {

// Time the flipper is given to settle after stopping before the final color
// check, so a face that is still coasting past the sensor is not confirmed.
constexpr std::uint32_t toggle_settle_ms = 60;

}  // namespace

Intake::Intake(int motor_port) : motor_(motor_port) {}

void Intake::in(double speed) {
  motor_.spin(speed);
}

void Intake::out(double speed) {
  motor_.spin(-speed);
}

void Intake::stop() {
  motor_.spin(0.0);
}

// Autonomous toggling turns the flippers the opposite way from the original
// implementation (positive motor degrees instead of negative). Driver control
// never calls this; only autonomous actions and route commands do.
void Intake::toggle() {
  motor_.spin_degrees(toggle_quarter_degrees, toggle_speed);
}

void Intake::toggle(int quarters) {
  const int steps = quarters < 1 ? 1 : quarters;
  motor_.spin_degrees(toggle_quarter_degrees * steps, toggle_speed);
}

bool Intake::toggle_to_color(const hardware::ColorSensor& sensor,
                             const hardware::RGB& target, double speed,
                             double max_degrees, std::uint32_t poll_ms,
                             int confirm_samples,
                             const std::function<bool()>& keep_engaged) {
  const double command = std::min(std::abs(speed), 127.0);
  if (confirm_samples < 1) confirm_samples = 1;
  if (command <= 0.0) return false;

  constexpr int max_engage_drives = 4;
  int engage_drives = 0;
  const double start = motor_.position();

  // Without a color sensor there is nothing to confirm against, so the move
  // falls back to a fixed spin budget instead of waiting on a reading that can
  // never arrive. The fallback is far smaller than the configured turn budget.
  const bool sensor_installed = sensor.is_installed();
  if (!sensor_installed) {
    debug::log::warn("toggle: color sensor not installed, running fallback");
  }
  const double limit = sensor_installed
                           ? std::max(1.0, std::abs(max_degrees))
                           : std::max(1.0, toggle_quarter_degrees *
                                               static_cast<double>(
                                                   toggle_fallback_quarters));

  while (std::abs(motor_.position() - start) < limit) {
    motor_.spin(command);

    // Sample the color continuously while the flipper is turning. Requiring a
    // few matching samples in a row keeps a single noisy reading from stopping
    // the move, and requiring the motor to have moved before accepting a match
    // keeps a toggle that starts on its target face from confirming instantly and
    // never turning.
    int matches = 0;
    while (std::abs(motor_.position() - start) < limit) {
      if (std::abs(motor_.position() - start) > 0.0) {
        if (sensor.get_color() == target) {
          if (++matches >= confirm_samples) break;
        } else {
          matches = 0;
        }
      }
      // Keep the robot against the Toggle while the flippers turn. The caller
      // checks its distance sensor here, so a drift away is corrected during
      // the move instead of only between quarter-turns. The engage drive is
      // bounded so a missing Toggle cannot pull the robot away forever.
      bool drove = false;
      if (keep_engaged && engage_drives < max_engage_drives) {
        drove = keep_engaged();
        if (drove) ++engage_drives;
      }
      pros::delay(poll_ms);
    }
    motor_.stop(pros::E_MOTOR_BRAKE_HOLD);

    // Final check at rest: a face seen while the flipper is moving may not be
    // the one it settles on, so only an at-rest reading ends the action.
    pros::delay(toggle_settle_ms);
    if (sensor.get_color() == target) return true;
  }

  // A blind fallback turn cannot be confirmed, but once its budget is used the
  // move is complete, so report success instead of retrying the fallback spin.
  if (!sensor_installed) {
    debug::log::warn("toggle: fallback spin complete");
    return true;
  }
  return sensor.get_color() == target;
}

double Intake::current_draw() const {
  return motor_.current_draw();
}

}  // namespace robot
