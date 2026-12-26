// Decides where the servo goes. No hardware access, so it can be tested without
// a board. Pulse range, speed and dead zone were tested on the real servo.
#pragma once

#include <stdint.h>

#ifndef constrain
#define constrain(value, low, high) ((value) < (low) ? (low) : ((value) > (high) ? (high) : (value)))
#endif

namespace tracker {

constexpr uint32_t PWM_FREQUENCY_HZ = 50;
constexpr uint8_t PWM_BITS = 14;
constexpr uint32_t PWM_PERIOD_US = 1000000 / PWM_FREQUENCY_HZ;
constexpr int MIN_PULSE_US = 600;    // at 0 degrees
constexpr int MAX_PULSE_US = 2400;   // at 180 degrees

// Only the commands are limited. The pulse range above still belongs to 0 to 180.
constexpr int MIN_ANGLE = 20;
constexpr int MAX_ANGLE = 160;
constexpr int NEUTRAL_ANGLE = 90;
constexpr int STEP_DEG = 1;       // one step per move keeps the motion slow and smooth
constexpr int DIRECTION = 1;      // -1 if the servo turns away from the light

constexpr int DEADZONE = 30;      // ADC counts between LDR 1 and LDR 2
constexpr int MIN_LIGHT = 40;     // ADC counts, mean of LDR 1 and LDR 2

// Room light: LDR 1 and LDR 2 must both match the reference that command B
// recorded. The level is their mean, the balance is their difference. A lamp that
// lights both sensors equally changes the level, so it does not count as room light.
constexpr int AMBIENT_LEVEL_ENTER = 40;    // ADC counts away from the reference
constexpr int AMBIENT_LEVEL_EXIT = 60;     // wider than ENTER, so noise cannot toggle it
constexpr int AMBIENT_BALANCE_ENTER = 25;
constexpr int AMBIENT_BALANCE_EXIT = 40;
constexpr uint32_t AMBIENT_CONFIRM_MS = 500;

// If the light changes again during several returns in a row, the match is not
// reliable. The servo then waits longer before it tries again.
constexpr int FAILED_RETURNS = 3;
constexpr uint32_t AMBIENT_RETRY_MS = 5000;
constexpr uint32_t NEUTRAL_SETTLED_MS = 2000;

constexpr uint32_t CALIBRATION_SETTLE_MS = 500;    // at 90 degrees, before measuring
constexpr uint32_t CALIBRATION_MEASURE_MS = 2000;
constexpr int CALIBRATION_MAX_SPREAD = 30;         // highest minus lowest reading

enum class Mode : uint8_t { Tracking, Stopped, Centering, Calibrating };
enum class Calibration : uint8_t { None, Done, Unsteady, BadLight };

struct Light {
  int left;        // LDR 1, filtered
  int right;       // LDR 2, filtered
  bool zero;       // one of the two reads nothing, for example a loose wire
  bool saturated;  // one of the two is at the end of its range
};

struct Reference {
  int left = 0;    // 0 means not calibrated
  int right = 0;
  bool valid() const { return left > 0 && right > 0; }
};

struct Decision {
  int angle;           // commanded angle; equal to the current one means hold
  const char *status;
};

inline int distance(int a, int b) { return a > b ? a - b : b - a; }

class Tracker {
 public:
  Reference reference;

  void setMode(Mode mode) {
    mode_ = mode;
    leaveAmbient();
    failedReturns_ = 0;
    centered_ = measuring_ = false;
  }

  // The result of the last calibration, reported once.
  Calibration takeCalibration() {
    const Calibration result = calibration_;
    calibration_ = Calibration::None;
    return result;
  }

  // Call once per servo move. `angle` is the last command that was really written.
  Decision decide(uint32_t now, const Light &light, int angle) {
    switch (mode_) {
      case Mode::Stopped: return {angle, "MANUAL HOLD"};
      case Mode::Centering: return angle == NEUTRAL_ANGLE ? Decision{angle, "CENTERED"} : Decision{towardNeutral(angle), "CENTERING"};
      case Mode::Calibrating: return calibrate(now, light, angle);
      default: return track(now, light, angle);
    }
  }

 private:
  enum class Ambient : uint8_t { No, Confirming, Confirmed };

  static int towardNeutral(int angle) { return angle + constrain(NEUTRAL_ANGLE - angle, -STEP_DEG, STEP_DEG); }

  static const char *unsafe(const Light &light) {
    if ((light.left + light.right) / 2 < MIN_LIGHT) return "LOW LIGHT";
    if (light.zero) return "ZERO READING - HOLD";
    if (light.saturated) return "SATURATED";
    return nullptr;
  }

  void leaveAmbient() {
    ambient_ = Ambient::No;
    returning_ = false;
  }

  // Room light needs a steady match before it counts, and a clear change to end.
  void watchAmbient(uint32_t now, const Light &light) {
    const int level = distance(light.left + light.right, reference.left + reference.right) / 2;
    const int balance = distance(light.left - light.right, reference.left - reference.right);
    const bool confirmed = ambient_ == Ambient::Confirmed;
    const bool matches = reference.valid() && level <= (confirmed ? AMBIENT_LEVEL_EXIT : AMBIENT_LEVEL_ENTER) &&
                         balance <= (confirmed ? AMBIENT_BALANCE_EXIT : AMBIENT_BALANCE_ENTER);
    if (!matches) {
      const bool failed = returning_ || (confirmed && moved_ && now - since_ < NEUTRAL_SETTLED_MS);
      if (failed && failedReturns_ < FAILED_RETURNS) failedReturns_++;
      leaveAmbient();
    } else if (ambient_ == Ambient::No) {
      ambient_ = Ambient::Confirming;
      since_ = now;
    } else if (ambient_ == Ambient::Confirming) {
      if (now - since_ < (failedReturns_ >= FAILED_RETURNS ? AMBIENT_RETRY_MS : AMBIENT_CONFIRM_MS)) return;
      ambient_ = Ambient::Confirmed;
      since_ = now;
      moved_ = false;
    }
  }

  Decision track(uint32_t now, const Light &light, int angle) {
    if (const char *reason = unsafe(light)) {
      leaveAmbient();
      return {angle, reason};
    }

    watchAmbient(now, light);
    if (ambient_ == Ambient::Confirmed) {
      if (angle != NEUTRAL_ANGLE) {
        returning_ = moved_ = true;
        since_ = now;
        return {towardNeutral(angle), "AMBIENT RETURN"};
      }
      returning_ = false;
      if (now - since_ >= NEUTRAL_SETTLED_MS) failedReturns_ = 0;
      return {angle, "NEUTRAL"};
    }

    const int difference = light.left - light.right;
    // An unevenly lit room can exceed the dead zone. While the match is being
    // confirmed the servo waits instead of following it.
    if (ambient_ == Ambient::Confirming || distance(difference, 0) <= DEADZONE) return {angle, "BALANCED"};

    const bool toLeft = difference > 0;
    const int target = constrain(angle + (toLeft ? STEP_DEG : -STEP_DEG) * DIRECTION, MIN_ANGLE, MAX_ANGLE);
    if (target == angle) return {angle, "ANGLE LIMIT"};
    return {target, toLeft ? "TRACKING LEFT" : "TRACKING RIGHT"};
  }

  Decision calibrate(uint32_t now, const Light &light, int angle) {
    constexpr const char *STATUS = "AMBIENT CALIBRATION";
    if (angle != NEUTRAL_ANGLE) return {towardNeutral(angle), STATUS};
    if (!centered_) {
      centered_ = true;
      since_ = now;
    }
    if (now - since_ < CALIBRATION_SETTLE_MS) return {angle, STATUS};
    if (unsafe(light) != nullptr) return finishCalibration(Calibration::BadLight, angle);

    if (!measuring_) {
      measuring_ = true;
      count_ = sumLeft_ = sumRight_ = 0;
      lowLeft_ = highLeft_ = light.left;
      lowRight_ = highRight_ = light.right;
    }
    count_++;
    sumLeft_ += light.left;
    sumRight_ += light.right;
    if (light.left < lowLeft_) lowLeft_ = light.left;
    if (light.left > highLeft_) highLeft_ = light.left;
    if (light.right < lowRight_) lowRight_ = light.right;
    if (light.right > highRight_) highRight_ = light.right;
    if (highLeft_ - lowLeft_ > CALIBRATION_MAX_SPREAD || highRight_ - lowRight_ > CALIBRATION_MAX_SPREAD) {
      return finishCalibration(Calibration::Unsteady, angle);
    }
    if (now - since_ < CALIBRATION_SETTLE_MS + CALIBRATION_MEASURE_MS) return {angle, STATUS};

    reference.left = (sumLeft_ + count_ / 2) / count_;
    reference.right = (sumRight_ + count_ / 2) / count_;
    return finishCalibration(Calibration::Done, angle);
  }

  // A failed calibration keeps the previous reference. Tracking continues either way.
  Decision finishCalibration(Calibration result, int angle) {
    setMode(Mode::Tracking);
    calibration_ = result;
    return {angle, "AMBIENT CALIBRATION"};
  }

  Mode mode_ = Mode::Tracking;
  Ambient ambient_ = Ambient::No;
  bool returning_ = false;
  bool moved_ = false;         // this match brought the servo back to neutral
  int failedReturns_ = 0;
  uint32_t since_ = 0;

  Calibration calibration_ = Calibration::None;
  bool centered_ = false;
  bool measuring_ = false;
  int count_ = 0, sumLeft_ = 0, sumRight_ = 0;
  int lowLeft_ = 0, highLeft_ = 0, lowRight_ = 0, highRight_ = 0;
};

inline uint32_t dutyForAngle(int angle) {
  const uint32_t pulse = MIN_PULSE_US + static_cast<uint32_t>(MAX_PULSE_US - MIN_PULSE_US) * angle / 180;
  return (pulse << PWM_BITS) / PWM_PERIOD_US;
}

}  // namespace tracker
