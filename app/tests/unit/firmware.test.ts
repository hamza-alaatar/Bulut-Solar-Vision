import { describe, expect, it } from 'vitest';
import { exampleSecrets, firmwareHello, firmwareTelemetry, headerSource, servoSource, sketchSource } from '../../../tools/firmware-packets.mjs';
import { parseDeviceMessage } from '../../src/core/protocol/parse';
import { LDR_CHANNELS, LDR_MAX } from '../../src/core/protocol/schema';
import { DEFAULT_TRACKING_CONFIG } from '../../src/core/tracking/lightAnalysis';
import { parseDeviceAddress } from '../../src/core/transport/deviceAddress';

/** Reads the real sketch, so firmware and browser cannot drift apart unnoticed. */
describe('ESP32 sketch against protocol v1', () => {
  const longest = { boot: 'esp32-ffffffff', seq: 0xffff_ffff, up: 0xffff_ffff, ldr: [1023, 1023, 1023, 1023], status: 'DEGRADED', faults: ['SENSOR_SATURATED'] };
  const setting = (name: string) => Number(new RegExp(`${name} = (\\d+)`).exec(sketchSource)?.[1]);

  it.each([
    { boot: 'esp32-0000002a', seq: 1, up: 50, ldr: [850, 320, 790, 310], status: 'OK', faults: [] },
    { boot: 'esp32-0000002a', seq: 2, up: 100, ldr: [0, 0, 0, 0], status: 'OK', faults: [] },
    longest,
  ])('its telemetry format is accepted unchanged: $ldr', (packet) => {
    expect(parseDeviceMessage(firmwareTelemetry(packet))).toEqual({ ok: true, message: { v: 1, type: 'telemetry', ...packet } });
  });

  it('its hello message is accepted', () => {
    const fw = /FIRMWARE\[\] = "([^"]+)"/.exec(sketchSource)?.[1] ?? '';
    expect(parseDeviceMessage(firmwareHello({ boot: longest.boot, fw }))).toEqual({ ok: true, message: { v: 1, type: 'hello', boot: longest.boot, fw } });
  });

  it('the longest packet fits its buffer', () => {
    const size = Number(/MESSAGE_SIZE = (\d+)/.exec(headerSource)?.[1]);
    expect(firmwareTelemetry(longest).length).toBeLessThan(size);
  });

  it('uses the agreed pins, addresses, rates and saturation level', () => {
    const pins = /LDR_PINS\[[^\]]*\] = \{([^}]*)\}/.exec(sketchSource)?.[1]?.split(',').map(Number);
    expect(pins).toEqual(LDR_CHANNELS.map(({ gpio }) => gpio));
    const address = parseDeviceAddress('10.1.2.3');
    const routes = [...sketchSource.matchAll(/\.uri = "([^"]+)"/g)].map(([, uri]) => uri);
    expect(address.ok && routes).toEqual(address.ok && ['/', ...[address.endpoints.telemetryUrl, address.endpoints.diagnosticUrl].map((url) => new URL(url).pathname)]);
    expect([setting('SAMPLE_PERIOD_MS'), setting('PUBLISH_PERIOD_MS')]).toEqual([20, 50]);
    expect(headerSource).toContain(`ADC_MAX = ${LDR_MAX}`);
    expect(headerSource).toContain(`SATURATION_LEVEL = ADC_MAX - ${DEFAULT_TRACKING_CONFIG.saturationMargin}`);
  });

  it('drives only the servo pin, with the tested limits', () => {
    expect(setting('SERVO_PIN')).toBe(25);
    expect([...sketchSource.matchAll(/ledc\w+\((\w+)/g)].map(([, pin]) => pin)).toEqual(['SERVO_PIN', 'SERVO_PIN']);
    expect(sketchSource).not.toMatch(/#include\s*<\w*Servo|pinMode\(|digitalWrite\(|analogWrite\(|dacWrite\(|mcpwm/i);
    const servo = (name: string) => Number(new RegExp(`${name} = (-?\\d+)`).exec(servoSource)?.[1]);
    expect(['PWM_FREQUENCY_HZ', 'PWM_BITS', 'MIN_PULSE_US', 'MAX_PULSE_US', 'MIN_ANGLE', 'MAX_ANGLE', 'NEUTRAL_ANGLE', 'STEP_DEG', 'DIRECTION', 'DEADZONE', 'MIN_LIGHT'].map(servo)).toEqual([50, 14, 600, 2400, 20, 160, 90, 1, 1, 30, 40]);
    expect(setting('MOVE_PERIOD_MS')).toBe(30);
  });

  it('keeps the servo out of the telemetry and out of reach of the network', () => {
    expect(headerSource).not.toMatch(/servo|angle/i);
    const server = sketchSource.slice(sketchSource.indexOf('// ------------------------------------------------------------------ Server'), sketchSource.indexOf('// ------------------------------------------------------------------- Wi-Fi'));
    expect(server.length).toBeGreaterThan(1000);
    expect(server).not.toMatch(/servo/i);
  });

  it('never blocks the servo loop', () => {
    const loop = sketchSource.slice(sketchSource.indexOf('void loop()'));
    expect([...sketchSource.matchAll(/\bdelay\((\w+)\)/g)].map(([, ms]) => ms)).toEqual(['1']);
    expect(loop).toContain('moveServo()');
    expect(sketchSource).not.toMatch(/WiFi\.disconnect\(|waitForConnectResult/);
  });

  it('contains no Wi-Fi credentials', () => {
    expect(sketchSource).not.toMatch(/#define\s+(WIFI|AP)_/);
    expect(sketchSource).toContain('WiFi.begin(WIFI_SSID, WIFI_PASSWORD)');
    expect(exampleSecrets).toMatch(/#define WIFI_SSID "YOUR_WIFI_NAME"\r?\n#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"\s*$/);
  });

  it('joins the local network, takes whatever address the router gives and prints it', () => {
    expect(sketchSource).toContain('WiFi.mode(WIFI_STA)');
    expect(sketchSource).not.toMatch(/softAP|WIFI_AP|WiFi\.config\(|IPAddress \w+\(\d/);
    expect(sketchSource).toContain('"IP ADDRESS: %s\\n"');
    expect(sketchSource).toContain('BULUT SOLAR - CONNECTION SUCCESS');
  });

  it('leaves the brownout protection on', () => {
    expect(sketchSource + headerSource).not.toMatch(/RTC_CNTL|WRITE_PERI_REG|brown_?out_(disable|det)/i);
  });
});
