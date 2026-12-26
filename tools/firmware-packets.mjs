import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Builds packets with the printf formats taken from the ESP32 sketch itself.
 * The tests and the fake device therefore always use the real firmware format.
 */
const sketchFile = (/** @type {string} */ name) =>
  readFileSync(fileURLToPath(new URL(`../firmware/sensor_node/${name}`, import.meta.url)), 'utf8');

export const sketchSource = sketchFile('sensor_node.ino');
export const headerSource = sketchFile('telemetry.h');
export const servoSource = sketchFile('servo_tracker.h');
export const exampleSecrets = sketchFile('secrets.example.h');

function format(/** @type {string} */ name) {
  const literal = new RegExp(`${name}\\[\\]\\s*=\\s*R"\\((.*?)\\)"`, 's').exec(headerSource)?.[1];
  if (literal === undefined) throw new Error(`${name} not found in telemetry.h`);
  return literal;
}

function fill(/** @type {string} */ template, /** @type {unknown[]} */ values) {
  let used = 0;
  const text = template.replace(/%(?:lu|u|s)/g, () => String(values[used++]));
  if (used !== values.length) throw new Error(`Format takes ${used} values, got ${values.length}`);
  return text;
}

/**
 * @typedef {object} Packet
 * @property {string} boot
 * @property {number} seq
 * @property {number} up
 * @property {(number | null)[]} ldr
 * @property {string} [status]
 * @property {string[]} [faults]
 */

/** @param {Packet} packet */
export const firmwareTelemetry = ({ boot, seq, up, ldr, status = 'OK', faults = [] }) =>
  fill(format('TELEMETRY_FORMAT'), [boot, seq, up, ...ldr, status, faults.map((fault) => `"${fault}"`).join(',')]);

/** @param {{ boot: string, fw: string }} hello */
export const firmwareHello = ({ boot, fw }) => fill(format('HELLO_FORMAT'), [boot, fw]);
