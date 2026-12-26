import { describe, expect, it } from 'vitest';
import fixtures from '../../../contracts/fixtures/telemetry-v1.json';
import { parseDeviceMessage } from '../../src/core/protocol/parse';
import { LDR_CHANNELS } from '../../src/core/protocol/schema';

describe('device message validation', () => {
  it.each(fixtures.valid)('accepts: $name', ({ raw }) => {
    expect(parseDeviceMessage(raw)).toMatchObject({ ok: true });
  });

  it.each(fixtures.invalid)('rejects: $name', ({ raw, reason }) => {
    expect(parseDeviceMessage(raw)).toMatchObject({ ok: false, reason });
  });

  it.each([undefined, null, 42, {}, new ArrayBuffer(4)])('rejects a non-text frame (%s)', (raw) => {
    expect(parseDeviceMessage(raw)).toMatchObject({ ok: false, reason: 'not-text' });
  });

  it('strips angles, so a device can never set the orientation of the virtual farm', () => {
    const raw = JSON.stringify({
      v: 1, type: 'telemetry', boot: 'b', seq: 1, up: 1, ldr: [1, 2, 3, 4], status: 'OK', faults: [],
      servo: { h: 90, v: 45 }, target: { h: 1 }, output: { h: 1 },
    });
    const result = parseDeviceMessage(raw);
    expect(result.ok && Object.keys(result.message).sort()).toEqual(['boot', 'faults', 'ldr', 'seq', 'status', 'type', 'up', 'v']);
  });

  it('keeps an unreadable sensor as null instead of zero', () => {
    const raw = '{"v":1,"type":"telemetry","boot":"b","seq":1,"up":1,"ldr":[1,null,3,4],"status":"FAULT","faults":[]}';
    const result = parseDeviceMessage(raw);
    expect(result.ok && result.message.type === 'telemetry' && result.message.ldr[1]).toBeNull();
  });

  it('documents the wired sensor order', () => {
    expect(LDR_CHANNELS.map(({ id, position, gpio }) => [id, position, gpio])).toEqual([
      ['LDR 01', 'Top left', 34],
      ['LDR 02', 'Top right', 35],
      ['LDR 03', 'Bottom left', 32],
      ['LDR 04', 'Bottom right', 33],
    ]);
  });
});
