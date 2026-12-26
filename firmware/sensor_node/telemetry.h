// Pure logic of the sensor node. No Arduino dependencies, so it can be tested
// without a board. The packet formats below are read by the browser tests: a
// change that breaks protocol v1 (docs/protocol-v1.md) fails `npm test`.
#pragma once

#include <stddef.h>
#include <stdint.h>
#include <stdio.h>

namespace telemetry {

constexpr uint8_t CHANNELS = 4;
constexpr uint16_t ADC_MAX = 1023;
// Same margin as the browser: readings this close to the top count as saturated.
constexpr uint16_t SATURATION_LEVEL = ADC_MAX - 8;
constexpr size_t MESSAGE_SIZE = 256;

constexpr char TELEMETRY_FORMAT[] =
    R"({"v":1,"type":"telemetry","boot":"%s","seq":%lu,"up":%lu,"ldr":[%u,%u,%u,%u],"status":"%s","faults":[%s]})";
constexpr char HELLO_FORMAT[] = R"({"v":1,"type":"hello","boot":"%s","fw":"%s"})";

struct Readings {
  uint16_t ldr[CHANNELS];
};

// Four clipped sensors look balanced, but they carry no direction at all.
inline bool allSaturated(const Readings &readings) {
  for (uint16_t value : readings.ldr) {
    if (value < SATURATION_LEVEL) return false;
  }
  return true;
}

inline void formatTelemetry(char (&out)[MESSAGE_SIZE], const char *boot, uint32_t seq, uint32_t uptimeMs,
                            const Readings &readings) {
  const bool saturated = allSaturated(readings);
  snprintf(out, sizeof(out), TELEMETRY_FORMAT, boot, static_cast<unsigned long>(seq),
           static_cast<unsigned long>(uptimeMs), readings.ldr[0], readings.ldr[1], readings.ldr[2], readings.ldr[3],
           saturated ? "DEGRADED" : "OK", saturated ? "\"SENSOR_SATURATED\"" : "");
}

inline void formatHello(char (&out)[MESSAGE_SIZE], const char *boot, const char *firmware) {
  snprintf(out, sizeof(out), HELLO_FORMAT, boot, firmware);
}

// First-order low-pass filter. timeConstantMs = 0 turns it off.
class SmoothingFilter {
 public:
  SmoothingFilter(float timeConstantMs, float periodMs) : weight_(periodMs / (timeConstantMs + periodMs)) {}

  void add(float sample) {
    value_ = primed_ ? value_ + weight_ * (sample - value_) : sample;
    primed_ = true;
  }

  uint16_t reading() const {
    const float rounded = value_ + 0.5f;
    return rounded >= ADC_MAX ? ADC_MAX : static_cast<uint16_t>(rounded);
  }

 private:
  float weight_;
  float value_ = 0;
  bool primed_ = false;
};

// Non-blocking periodic timer. It keeps the average rate, survives the 49 day
// millis() overflow, and drops missed ticks instead of firing them in a burst.
class Interval {
 public:
  explicit Interval(uint32_t periodMs) : period_(periodMs) {}

  bool due(uint32_t now) {
    if (now - last_ < period_) return false;
    last_ += period_;
    if (now - last_ >= period_) last_ = now;
    return true;
  }

 private:
  uint32_t period_;
  uint32_t last_ = 0;
};

}  // namespace telemetry
