import { beforeEach, describe, expect, it } from 'vitest';
import { RingTable } from '../../src/core/analytics/RingTable';
import { SessionRecorder, type SampleContext } from '../../src/core/analytics/SessionRecorder';
import { csvFileName, eventsCsv, samplesCsv } from '../../src/core/analytics/csv';
import type { Telemetry } from '../../src/core/protocol/schema';
import type { Delivery } from '../../src/core/session/TelemetrySession';
import { analyzeLight } from '../../src/core/tracking/lightAnalysis';

const EVEN: Telemetry['ldr'] = [640, 640, 640, 640];
const STANDARD = { decimalComma: false, timeOrigin: Date.UTC(2026, 0, 2) };
let context: SampleContext;
let recorder: SessionRecorder;
let time: number;
let seq: number;

beforeEach(() => {
  context = { farm: { az: 0, el: 48 }, light: null, following: true };
  recorder = new SessionRecorder(() => context);
  recorder.begin('SIMULATION');
  time = 1000;
  seq = 0;
});

/** One packet every 50 ms, with the 10 Hz tick of the application. */
function receive(ldr: Telemetry['ldr'] = EVEN, count = 1, delivery: Partial<Delivery> = {}) {
  for (let i = 0; i < count; i += 1) {
    time += 50;
    const { lost = 0, restarted = false, bytes = 120 } = delivery;
    seq += 1 + lost;
    const packet: Telemetry = { v: 1, type: 'telemetry', boot: 'a', seq, up: time, ldr, status: 'OK', faults: [] };
    recorder.onSample({ source: 'SIMULATION', receivedAt: time, packet, analysis: analyzeLight(ldr) }, { lost, restarted, bytes });
    if (seq % 2 === 0) recorder.tick(time, 'CONNECTED', 20);
  }
}
function silence(ms: number, paused = false) {
  for (let i = 0; i < ms; i += 100) {
    time += 100;
    recorder.tick(time, 'STALE', null, paused);
  }
}
const kinds = () => recorder.events.map(({ kind, text }) => `${kind}: ${text}`);

describe('ring table', () => {
  it('keeps the newest rows only and returns real rows when it thins them out', () => {
    const table = new RingTable(['a'], 100);
    for (let i = 0; i < 250; i += 1) table.push(i, { a: i * 10 });
    expect(table.size).toBe(100);
    expect(table.read(['a']).time[0]).toBe(150);
    const { time: times, values } = table.read(['a'], 150, 20);
    expect(times.length).toBeLessThanOrEqual(21);
    expect(values[0]).toEqual(times.map((t) => t * 10));
  });

  it('picks the same rows while the window moves on, and never drops a gap', () => {
    const table = new RingTable(['a'], 1000);
    for (let i = 0; i < 400; i += 1) table.push(i, { a: i });
    const before = table.read(['a'], 0, 40).time;
    table.pushGap(400);
    for (let i = 401; i < 405; i += 1) table.push(i, { a: i });
    const { time: after, values } = table.read(['a'], 4, 41);
    expect(before.filter((t) => t >= 4).every((t) => after.includes(t))).toBe(true);
    expect(values[0]?.[after.indexOf(400)]).toBeNull();
  });
});

describe('session recorder', () => {
  it('counts packets, loss, frequency and connected time', () => {
    receive(EVEN, 200);
    receive(EVEN, 1, { lost: 3, restarted: false });
    expect(recorder.summary()).toMatchObject({ source: 'SIMULATION', packets: 201, lost: 3, restarts: 0, interruptions: 0, stability: 1 });
    expect(recorder.summary().lossShare).toBeCloseTo(3 / 204);
    expect(recorder.summary().frequency).toBeCloseTo(20, 0);
    expect(recorder.summary().illumination).toBeCloseTo(640 / 1023);
    expect(kinds()).toEqual(['loss: 3 packets lost']);
  });

  it('counts the valid sensor values and the size of the packets', () => {
    receive(EVEN, 10, { bytes: 120 });
    receive([640, null, 640, 640], 10, { bytes: 130 });
    expect(recorder.summary()).toMatchObject({ packets: 20, sensorValues: 70, packetBytes: 125 });
    recorder.begin('LIVE');
    expect(recorder.summary()).toMatchObject({ packets: 0, sensorValues: 0, packetBytes: null });
  });

  it('records an interruption with its duration, and a pause by the user is not one', () => {
    receive(EVEN, 40);
    silence(2000);
    receive(EVEN, 40);
    expect(recorder.summary()).toMatchObject({ interruptions: 1 });
    expect(recorder.summary().stability).toBeCloseTo(0.67, 1);
    const [event] = recorder.events;
    expect(event).toMatchObject({ kind: 'connection', open: false });
    expect((event?.endedAt ?? 0) - (event?.time ?? 0)).toBeCloseTo(2000, -2);

    const { durationMs } = recorder.summary();
    silence(60_000, true);
    expect(recorder.summary()).toMatchObject({ durationMs, interruptions: 1 });
  });

  it('records saturation and darkness once, although the readings flicker at the threshold', () => {
    receive(EVEN, 4);
    for (let i = 0; i < 10; i += 1) {
      receive([1023, 1023, 1023, 1023], 3);
      receive(EVEN, 2);
    }
    expect(kinds()).toEqual(['saturation: All four sensors saturated']);
    receive(EVEN, 60);
    receive([1023, 500, 500, 500], 5);
    receive([4, 2, 5, 3], 10);
    expect(kinds().slice(1)).toEqual(['saturation: LDR 01 saturated', 'low-light: Too dark to find a direction']);
    expect(recorder.events.at(-1)).toMatchObject({ open: true, endedAt: null });
  });

  it('measures the response from the last change of the light until the farm faces it', () => {
    context = { ...context, light: { az: 45, el: 48 } };
    receive(EVEN, 40);
    context = { ...context, farm: { az: 44, el: 48 } };
    receive();
    expect(recorder.summary()).toMatchObject({ responses: 1, medianResponseMs: 2000, lastResponseMs: 2000 });
    expect(kinds()).toEqual(['response: Faced the light from SW after 2.0 s']);
    receive(EVEN, 100);
    expect(recorder.summary().responses).toBe(1);
  });

  it('does not count a moving light, a tiny correction or the manual view as a response', () => {
    for (let az = 0; az < 160; az += 2) {
      context = { ...context, light: { az, el: 48 }, farm: { az: az - 12, el: 48 } };
      receive();
    }
    context = { ...context, following: false, light: { az: 0, el: 48 }, farm: { az: 90, el: 48 } };
    receive(EVEN, 5);
    context = { ...context, farm: { az: 0, el: 48 } };
    receive(EVEN, 5);
    context = { ...context, following: true, light: { az: 5, el: 48 } };
    receive(EVEN, 5);
    context = { ...context, farm: { az: 5, el: 48 } };
    receive(EVEN, 5);
    expect(recorder.summary().responses).toBe(0);
  });

  it('shares the time between the virtual directions', () => {
    context = { ...context, light: { az: 0, el: 48 } };
    receive(EVEN, 30);
    context = { ...context, light: { az: 90, el: 48 } };
    receive(EVEN, 10);
    expect(recorder.directions(0).filter(({ share }) => share > 0)).toEqual([{ point: 'S', share: 0.75 }, { point: 'W', share: 0.25 }]);
  });

  it('forgets everything when the source changes, so live and simulated values never mix', () => {
    receive(EVEN, 20);
    recorder.note(time, 'Scenario: Passing clouds');
    recorder.begin('LIVE');
    expect(recorder.samples.size).toBe(0);
    expect(recorder.events).toEqual([]);
    expect(recorder.summary()).toMatchObject({ source: 'LIVE', packets: 0, durationMs: 0, frequency: null });
    recorder.note(time, 'Nothing recorded yet');
    expect(recorder.events).toEqual([]);
  });
});

describe('CSV export', () => {
  it('writes one row per packet with its source, and no row for a gap', () => {
    context = { farm: { az: 45, el: 50 }, light: { az: 90, el: 48 }, following: true };
    receive([780, 420, 780, 420]);
    receive([780, 420, null, 420], 1, { lost: 2, restarted: false });
    const lines = samplesCsv(recorder, STANDARD, 400).trimEnd().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^time_utc,elapsed_s,source,sequence,device_uptime_ms,ldr1_adc,/);
    expect(lines[1]).toBe('2026-01-02T00:00:01.050Z,0,SIMULATION,1,1050,780,420,780,420,OK,58.7,-0.3,0,270,48,225,50,400,234.6,213.1');
    expect(lines[2]).toBe('2026-01-02T00:00:01.100Z,0.05,SIMULATION,4,1100,780,420,,420,INVALID,,,,270,48,225,50,400,,');
    expect(new Set(lines.map((line) => line.split(',').length)).size).toBe(1);
  });

  it('can use semicolons and decimal commas for Excel', () => {
    receive([780, 420, 780, 420]);
    expect(samplesCsv(recorder, { ...STANDARD, decimalComma: true }, 400).split('\r\n')[1]).toContain(';OK;58,7;-0,3;0;');
  });

  it('writes events with their duration and quotes separators', () => {
    receive(EVEN, 2);
    receive([1023, 1023, 500, 500], 40);
    receive(EVEN, 40);
    const lines = eventsCsv(recorder, STANDARD).split('\r\n');
    expect(lines[0]).toBe('time_utc,elapsed_s,source,event,description,duration_s');
    expect(lines[1]).toMatch(/,SIMULATION,saturation,"LDR 01, LDR 02 saturated",2$/);
  });

  it('names the file after its source', () => {
    expect(csvFileName('samples', 'LIVE', new Date(2026, 11, 24, 15, 30, 5))).toBe('bulut-solar-vision_live_samples_2026-12-24_15-30-05.csv');
  });
});
