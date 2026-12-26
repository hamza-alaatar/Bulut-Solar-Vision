// Bulut Solar Vision - Sensor Node
//
// Joins the local Wi-Fi, reads four LDR voltage dividers and publishes them:
//   http://DEVICE_IP/                   connection check, plain text
//   ws://DEVICE_IP/ws                   telemetry, 20 packets per second
//   http://DEVICE_IP/api/v1/sensors     latest packet as JSON
//
// LDR 1 and LDR 2 also turn one servo on GPIO 25. That works without Wi-Fi and
// without a browser. Nothing on the network can move the servo, and its angle is
// not part of the telemetry: the browser turns its virtual panels on its own.
//
// Serial Monitor, 115200 baud: S = track, X = stop, C = go to the centre and stop,
// B = record the normal room light. The servo returns to 90 degrees when it comes back
//
// Board:      ESP32 Dev Module, package "esp32 by Espressif Systems" 3.3.8
// Libraries:  none to install, everything comes with the board package
// Wi-Fi:      enter your network in secrets.h

#include <Preferences.h>
#include <WiFi.h>
#include <esp_http_server.h>
#include <lwip/sockets.h>

#include <atomic>

#include "servo_tracker.h"
#include "telemetry.h"

#if !defined(CONFIG_IDF_TARGET_ESP32)
#error "Select the board: Tools > Board > esp32 > ESP32 Dev Module"
#endif

#if __has_include("secrets.h")
#include "secrets.h"
#else
#error "secrets.h is missing. Copy secrets.example.h as secrets.h and enter your Wi-Fi details."
#endif
static_assert(sizeof(WIFI_SSID) > 1, "Enter your Wi-Fi name and password in the secrets.h tab, then upload again.");
static_assert(sizeof(WIFI_PASSWORD) > 8, "Enter the Wi-Fi password in the secrets.h tab, then upload again.");

// ---------------------------------------------------------------- Settings

// Top Left, Top Right, Bottom Left, Bottom Right. All are ADC1 pins, because
// ADC2 cannot be used together with Wi-Fi.
constexpr uint8_t LDR_PINS[telemetry::CHANNELS] = {34, 35, 32, 33};

constexpr uint32_t SAMPLE_PERIOD_MS = 20;    // 50 Hz
constexpr uint32_t PUBLISH_PERIOD_MS = 50;   // 20 Hz
constexpr uint32_t MOVE_PERIOD_MS = 30;      // one servo step at most
constexpr uint32_t LOG_PERIOD_MS = 200;      // 5 lines per second
constexpr uint8_t READS_PER_SAMPLE = 8;      // averaged to reduce ADC noise
constexpr float SMOOTHING_MS = 40;           // 0 turns smoothing off

constexpr uint8_t SERVO_PIN = 25;
constexpr size_t SERIAL_BUFFER = 1024;       // printing must never hold up the servo
constexpr uint32_t STATUS_PERIOD_MS = 5000;
constexpr uint32_t WIFI_HINT_PERIOD_MS = 5000;
constexpr uint32_t WIFI_RESTART_PERIOD_MS = 30000;

constexpr char FIRMWARE[] = "sensor-node-0.5.0";

// ------------------------------------------------------------------- State

using telemetry::MESSAGE_SIZE;

telemetry::SmoothingFilter filters[telemetry::CHANNELS] = {
    {SMOOTHING_MS, SAMPLE_PERIOD_MS},
    {SMOOTHING_MS, SAMPLE_PERIOD_MS},
    {SMOOTHING_MS, SAMPLE_PERIOD_MS},
    {SMOOTHING_MS, SAMPLE_PERIOD_MS},
};
uint16_t lastSample[telemetry::CHANNELS] = {};  // newest reading before smoothing
char bootId[16];
uint32_t sequence = 0;

httpd_handle_t server = nullptr;

// Shared between the main loop, which writes, and the server task, which sends.
portMUX_TYPE messageLock = portMUX_INITIALIZER_UNLOCKED;
char latestMessage[MESSAGE_SIZE];
bool sendQueued = false;

std::atomic<int> browserCount{0};
std::atomic<uint8_t> wifiFailure{0};

// ----------------------------------------------------------------- Sensors

void sampleSensors() {
  for (uint8_t i = 0; i < telemetry::CHANNELS; i++) {
    uint32_t sum = 0;
    for (uint8_t n = 0; n < READS_PER_SAMPLE; n++) sum += analogRead(LDR_PINS[i]);
    filters[i].add(static_cast<float>(sum) / READS_PER_SAMPLE);
    lastSample[i] = sum / READS_PER_SAMPLE;
  }
}

telemetry::Readings currentReadings() {
  telemetry::Readings readings;
  for (uint8_t i = 0; i < telemetry::CHANNELS; i++) readings.ldr[i] = filters[i].reading();
  return readings;
}

// ------------------------------------------------------------------- Servo

bool pwmAttached = false;
int servoAngle = tracker::NEUTRAL_ANGLE;  // the last command, not a measured position
tracker::Tracker servoTracker;
const char *servoStatus = "STARTING";

bool writeServo(int angle) {
  const int target = constrain(angle, tracker::MIN_ANGLE, tracker::MAX_ANGLE);
  if (!pwmAttached || !ledcWrite(SERVO_PIN, tracker::dutyForAngle(target))) return false;
  servoAngle = target;
  return true;
}

void startServo() {
  pwmAttached = ledcAttach(SERVO_PIN, tracker::PWM_FREQUENCY_HZ, tracker::PWM_BITS);
  Serial.println(writeServo(tracker::NEUTRAL_ANGLE) ? "SERVO READY" : "PWM ERROR. The servo stays off, telemetry continues.");
}

void printReference() {
  const tracker::Reference &room = servoTracker.reference;
  if (!room.valid()) {
    Serial.println("AMBIENT REFERENCE: none. Send B in normal room light.");
    return;
  }
  Serial.printf("AMBIENT REFERENCE: LDR1 %d | LDR2 %d | DIFF %d\n", room.left, room.right, room.left - room.right);
}

// The reference survives a restart. It is written only after a successful calibration.
void loadReference() {
  Preferences store;
  if (store.begin("tracker", true)) {
    const int left = store.getInt("left", 0);
    const int right = store.getInt("right", 0);
    store.end();
    if (left > 0 && left < telemetry::SATURATION_LEVEL && right > 0 && right < telemetry::SATURATION_LEVEL) {
      servoTracker.reference.left = left;
      servoTracker.reference.right = right;
    }
  }
  printReference();
}

void saveReference() {
  Preferences store;
  const bool saved = store.begin("tracker", false) && store.putInt("left", servoTracker.reference.left) > 0 &&
                     store.putInt("right", servoTracker.reference.right) > 0;
  store.end();
  if (!saved) Serial.println("The reference could not be saved. It is lost at the next restart.");
}

void reportCalibration() {
  switch (servoTracker.takeCalibration()) {
    case tracker::Calibration::Done:
      Serial.println("AMBIENT CALIBRATION DONE, TRACKING ENABLED");
      printReference();
      if (tracker::distance(servoTracker.reference.left, servoTracker.reference.right) > tracker::DEADZONE) {
        Serial.println("WARNING: The room light is uneven. Tracking of weak lights is less exact.");
      }
      saveReference();
      break;
    case tracker::Calibration::Unsteady:
      Serial.println("AMBIENT CALIBRATION FAILED: The light changed. Keep hands and lamps away, then send B again.");
      printReference();
      break;
    case tracker::Calibration::BadLight:
      Serial.println("AMBIENT CALIBRATION FAILED: LDR1 or LDR2 is dark, zero or saturated.");
      printReference();
      break;
    default:
      break;
  }
}

// Smoothing hides a sudden zero or a sudden maximum for a moment, so the newest
// sample is checked as well.
tracker::Light trackingLight() {
  const telemetry::Readings now = currentReadings();
  tracker::Light light = {now.ldr[0], now.ldr[1], false, false};
  for (uint8_t i = 0; i < 2; i++) {
    if (now.ldr[i] == 0 || lastSample[i] == 0) light.zero = true;
    if (now.ldr[i] >= telemetry::SATURATION_LEVEL || lastSample[i] >= telemetry::SATURATION_LEVEL) light.saturated = true;
  }
  return light;
}

void moveServo() {
  if (!pwmAttached) {
    servoStatus = "PWM ERROR";
    return;
  }
  const tracker::Decision next = servoTracker.decide(millis(), trackingLight(), servoAngle);
  servoStatus = next.angle == servoAngle || writeServo(next.angle) ? next.status : "PWM ERROR";
  reportCalibration();
}

void readCommands() {
  while (Serial.available() > 0) {
    switch (Serial.read()) {
      case 'S': case 's':
        servoTracker.setMode(tracker::Mode::Tracking);
        Serial.println("TRACKING ENABLED");
        break;
      case 'X': case 'x':
        servoTracker.setMode(tracker::Mode::Stopped);
        Serial.println("TRACKING STOPPED");
        break;
      case 'C': case 'c':
        servoTracker.setMode(tracker::Mode::Centering);
        Serial.println("CENTERING, TRACKING DISABLED");
        break;
      case 'B': case 'b':
        servoTracker.setMode(tracker::Mode::Calibrating);
        Serial.println("AMBIENT CALIBRATION STARTED. Keep the normal room light for 5 seconds.");
        break;
      default:
        break;
    }
  }
}

// ------------------------------------------------------------------ Server

// Runs in the server task. If a slow client blocks it, the main loop keeps
// sampling and skips packets. The browser reports those as lost.
void broadcastLatest(void *) {
  char message[MESSAGE_SIZE];
  portENTER_CRITICAL(&messageLock);
  memcpy(message, latestMessage, sizeof(message));
  sendQueued = false;
  portEXIT_CRITICAL(&messageLock);

  int sockets[CONFIG_LWIP_MAX_SOCKETS];
  size_t count = CONFIG_LWIP_MAX_SOCKETS;
  if (httpd_get_client_list(server, &count, sockets) != ESP_OK) return;

  httpd_ws_frame_t frame = {};
  frame.type = HTTPD_WS_TYPE_TEXT;
  frame.payload = reinterpret_cast<uint8_t *>(message);
  frame.len = strlen(message);

  int browsers = 0;
  for (size_t i = 0; i < count; i++) {
    if (httpd_ws_get_fd_info(server, sockets[i]) != HTTPD_WS_CLIENT_WEBSOCKET) continue;
    if (httpd_ws_send_frame_async(server, sockets[i], &frame) == ESP_OK) {
      httpd_sess_update_lru_counter(server, sockets[i]);  // Never drop an active browser to free a socket.
      browsers++;
    } else {
      httpd_sess_trigger_close(server, sockets[i]);
    }
  }
  browserCount = browsers;
}

void publishTelemetry(uint32_t now) {
  char message[MESSAGE_SIZE];
  telemetry::formatTelemetry(message, bootId, ++sequence, now, currentReadings());

  portENTER_CRITICAL(&messageLock);
  memcpy(latestMessage, message, sizeof(message));
  const bool queueNow = server != nullptr && !sendQueued;
  if (queueNow) sendQueued = true;
  portEXIT_CRITICAL(&messageLock);

  if (queueNow && httpd_queue_work(server, broadcastLatest, nullptr) != ESP_OK) {
    portENTER_CRITICAL(&messageLock);
    sendQueued = false;
    portEXIT_CRITICAL(&messageLock);
  }
}

esp_err_t handleWebSocket(httpd_req_t *request) {
  // The server calls this once after the handshake, and again for every message
  // from the client. This node accepts no messages: an error closes the socket.
  if (request->method != HTTP_GET) return ESP_FAIL;

  const int socket = httpd_req_to_sockfd(request);
  if (httpd_ws_get_fd_info(request->handle, socket) != HTTPD_WS_CLIENT_WEBSOCKET) {
    return httpd_resp_send_err(request, HTTPD_400_BAD_REQUEST, "This address only accepts WebSocket connections.");
  }
  char message[MESSAGE_SIZE];
  telemetry::formatHello(message, bootId, FIRMWARE);
  httpd_ws_frame_t frame = {};
  frame.type = HTTPD_WS_TYPE_TEXT;
  frame.payload = reinterpret_cast<uint8_t *>(message);
  frame.len = strlen(message);
  return httpd_ws_send_frame(request, &frame);
}

// Same answer as the tested connection check.
esp_err_t handleRoot(httpd_req_t *request) {
  httpd_resp_set_type(request, "text/plain");
  httpd_resp_set_hdr(request, "Connection", "close");
  return httpd_resp_sendstr(request, "BULUT SOLAR - CONNECTION SUCCESS");
}

esp_err_t handleSensors(httpd_req_t *request) {
  char message[MESSAGE_SIZE];
  portENTER_CRITICAL(&messageLock);
  memcpy(message, latestMessage, sizeof(message));
  portEXIT_CRITICAL(&messageLock);

  httpd_resp_set_type(request, "application/json");
  httpd_resp_set_hdr(request, "Cache-Control", "no-store");
  httpd_resp_set_hdr(request, "Connection", "close");
  return httpd_resp_sendstr(request, message);
}

// Sends each small packet at once instead of waiting to fill a larger one.
esp_err_t disableSendDelay(httpd_handle_t, int socket) {
  const int on = 1;
  setsockopt(socket, IPPROTO_TCP, TCP_NODELAY, &on, sizeof(on));
  return ESP_OK;
}

bool startServer() {
  httpd_config_t config = HTTPD_DEFAULT_CONFIG();
  config.stack_size = 6144;
  config.send_wait_timeout = 1;    // seconds; a vanished browser must not block the others for long
  config.lru_purge_enable = true;  // a new connection replaces the least recently used one
  config.open_fn = disableSendDelay;

  httpd_handle_t started = nullptr;
  if (httpd_start(&started, &config) != ESP_OK) return false;

  httpd_uri_t rootRoute = {};
  rootRoute.uri = "/";
  rootRoute.method = HTTP_GET;
  rootRoute.handler = handleRoot;

  httpd_uri_t socketRoute = {};
  socketRoute.uri = "/ws";
  socketRoute.method = HTTP_GET;
  socketRoute.handler = handleWebSocket;
  socketRoute.is_websocket = true;

  httpd_uri_t sensorsRoute = {};
  sensorsRoute.uri = "/api/v1/sensors";
  sensorsRoute.method = HTTP_GET;
  sensorsRoute.handler = handleSensors;

  if (httpd_register_uri_handler(started, &rootRoute) != ESP_OK ||
      httpd_register_uri_handler(started, &socketRoute) != ESP_OK ||
      httpd_register_uri_handler(started, &sensorsRoute) != ESP_OK) {
    httpd_stop(started);
    return false;
  }
  server = started;
  return true;
}

// ------------------------------------------------------------------- Wi-Fi

void connectWiFi() {
  Serial.printf("WiFi: CONNECTING to \"%s\"\n", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

const char *wifiHint(uint8_t reason) {
  switch (reason) {
    case WIFI_REASON_NO_AP_FOUND:
      return "Network not found. Check the name in secrets.h. The ESP32 needs a 2.4 GHz network.";
    case WIFI_REASON_AUTH_FAIL:
    case WIFI_REASON_AUTH_EXPIRE:
    case WIFI_REASON_HANDSHAKE_TIMEOUT:
    case WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT:
      return "Login failed. Check the password in secrets.h.";
    case WIFI_REASON_NO_AP_FOUND_W_COMPATIBLE_SECURITY:
    case WIFI_REASON_NO_AP_FOUND_IN_AUTHMODE_THRESHOLD:
      return "The network must use WPA2 or WPA3 security.";
    default:
      return "Trying again.";
  }
}

void printAddresses() {
  const String ip = WiFi.localIP().toString();
  Serial.println("========================================");
  Serial.println("BULUT SOLAR VISION");
  Serial.println("WIFI CONNECTED");
  Serial.printf("IP ADDRESS: %s\n", ip.c_str());
  if (server != nullptr) {
    Serial.printf("WEBSOCKET: ws://%s/ws\n", ip.c_str());
    Serial.printf("HTTP: http://%s/api/v1/sensors\n", ip.c_str());
  } else {
    Serial.println("SERVER FAILED TO START. Press the EN button on the board.");
  }
  Serial.printf("SIGNAL: %d dBm\n", WiFi.RSSI());
  Serial.println("========================================");
}

// A power problem shows up here: the board restarts and the uptime begins again.
void printResetReason() {
  switch (esp_reset_reason()) {
    case ESP_RST_BROWNOUT:
      Serial.println("LAST RESET: BROWNOUT. The supply voltage dropped. Use a short USB cable and a stronger supply.");
      break;
    case ESP_RST_PANIC:
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT:
      Serial.println("LAST RESET: PROGRAM ERROR");
      break;
    default:
      Serial.println("LAST RESET: NORMAL");
  }
}

void printStatus(uint32_t now) {
  Serial.printf("NETWORK: signal %d dBm | browsers %d | packets %lu | uptime %lu s\n", WiFi.RSSI(), browserCount.load(),
                static_cast<unsigned long>(sequence), static_cast<unsigned long>(now / 1000));
}

void watchNetwork(uint32_t now) {
  static bool wasConnected = false;
  static IPAddress lastAddress;
  static uint32_t offlineSince = 0;
  static uint32_t lastHint = 0;
  static int lastBrowserCount = 0;

  const bool connected = WiFi.status() == WL_CONNECTED;
  // The router can hand out a different address at any time, so it is always printed again.
  if (connected && (!wasConnected || WiFi.localIP() != lastAddress)) {
    lastAddress = WiFi.localIP();
    if (server == nullptr) startServer();
    printAddresses();
  } else if (!connected && wasConnected) {
    Serial.println("WiFi: DISCONNECTED");
    offlineSince = lastHint = now;
  }
  wasConnected = connected;

  if (!connected) {
    if (now - lastHint >= WIFI_HINT_PERIOD_MS) {
      lastHint = now;
      const uint8_t reason = wifiFailure;
      if (reason != 0) {
        Serial.printf("WiFi: NOT CONNECTED (%s). %s\n",
                      WiFi.disconnectReasonName(static_cast<wifi_err_reason_t>(reason)), wifiHint(reason));
      }
    }
    // The Wi-Fi library reconnects by itself. This covers the cases it gives up on.
    if (now - offlineSince >= WIFI_RESTART_PERIOD_MS) {
      offlineSince = now;
      WiFi.reconnect();  // returns at once, so the servo keeps moving
    }
  }

  const int browsers = browserCount;
  if (browsers != lastBrowserCount) {
    Serial.printf("BROWSERS CONNECTED: %d\n", browsers);
    lastBrowserCount = browsers;
  }
}

// -------------------------------------------------------------------- Main

void printReadings() {
  static bool wasSaturated = false;
  const telemetry::Readings now = currentReadings();
  Serial.printf("LDR1: %u | LDR2: %u | LDR3: %u | LDR4: %u | SERVO: %d | DIFF: %d | STATUS: %s | REF: %d/%d\n", now.ldr[0], now.ldr[1],
                now.ldr[2], now.ldr[3], servoAngle, now.ldr[0] - now.ldr[1], servoStatus,
                servoTracker.reference.left, servoTracker.reference.right);

  const bool saturated = telemetry::allSaturated(now);
  if (saturated && !wasSaturated) {
    Serial.println("WARNING: All four sensors are at their maximum. No light direction can be measured.");
  }
  wasSaturated = saturated;
}

void setup() {
  Serial.setTxBufferSize(SERIAL_BUFFER);
  Serial.begin(115200);
  Serial.println();
  printResetReason();

  analogReadResolution(10);         // 0 to 1023
  analogSetAttenuation(ADC_11db);   // widest input range, up to about 3.1 V
  sampleSensors();
  loadReference();
  startServo();                     // before Wi-Fi: tracking does not depend on it

  WiFi.persistent(false);           // do not copy the credentials to the settings memory
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);             // power saving would delay packets by 100 ms or more
  WiFi.onEvent(
      [](arduino_event_id_t, arduino_event_info_t info) {
        const uint8_t reason = info.wifi_sta_disconnected.reason;
        if (reason != WIFI_REASON_ASSOC_LEAVE) wifiFailure = reason;  // our own disconnect
      },
      ARDUINO_EVENT_WIFI_STA_DISCONNECTED);

  // A new random value on every start lets the browser recognise a restart.
  snprintf(bootId, sizeof(bootId), "esp32-%08lx", static_cast<unsigned long>(esp_random()));

  connectWiFi();
}

void loop() {
  static telemetry::Interval sampling(SAMPLE_PERIOD_MS);
  static telemetry::Interval moving(MOVE_PERIOD_MS);
  static telemetry::Interval publishing(PUBLISH_PERIOD_MS);
  static telemetry::Interval logging(LOG_PERIOD_MS);
  static telemetry::Interval status(STATUS_PERIOD_MS);

  const uint32_t now = millis();
  readCommands();
  if (sampling.due(now)) sampleSensors();
  if (moving.due(now)) moveServo();
  if (publishing.due(now)) publishTelemetry(now);
  if (logging.due(now)) printReadings();
  watchNetwork(now);
  if (status.due(now) && WiFi.status() == WL_CONNECTED) printStatus(now);
  delay(1);
}

