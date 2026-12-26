import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TelemetryHistory } from '../../src/core/history/TelemetryHistory';
import type { Telemetry } from '../../src/core/protocol/schema';
import { deriveConnectionStatus, isDataCurrent } from '../../src/core/session/connectionStatus';
import { TelemetrySession } from '../../src/core/session/TelemetrySession';
import type { DataSource, Transport, TransportHandlers } from '../../src/core/transport/types';
import { SimulatedTransport } from '../../src/simulation/SimulatedTransport';

class ManualTransport implements Transport {
  handlers: TransportHandlers | null = null;
  stopped = false;
  constructor(readonly source: DataSource) {}
  start(handlers: TransportHandlers) { this.handlers = handlers; }
  stop() { this.stopped = true; }
  send(packet: Partial<Telemetry> | string) {
    const base = { v: 1, type: 'telemetry', boot: 'a', seq: 1, up: 50, ldr: [850, 320, 790, 310], status: 'OK', faults: [] };
    this.handlers?.onMessage(typeof packet === 'string' ? packet : JSON.stringify({ ...base, ...packet }));
  }
}

let time = 0;
beforeEach(() => { time = 1000; });

function openLive() {
  const session = new TelemetrySession(() => time);
  const live = new ManualTransport('LIVE');
  session.use(live);
  live.handlers?.onLink('open');
  return { session, live };
}

describe('connection status', () => {
  it.each([
    [0, 'CONNECTED'], [500, 'CONNECTED'], [501, 'DELAYED'], [1500, 'DELAYED'],
    [1501, 'STALE'], [5000, 'STALE'], [5001, 'DISCONNECTED'],
  ] as const)('an open link with %i ms old data is %s', (age, status) => {
    expect(deriveConnectionStatus('open', age)).toBe(status);
  });

  it('separates waiting, connecting, reconnecting and not configured', () => {
    expect(deriveConnectionStatus('open', null)).toBe('WAITING');
    expect(deriveConnectionStatus('connecting', null)).toBe('CONNECTING');
    expect(deriveConnectionStatus('reconnecting', 10)).toBe('RECONNECTING');
    expect(deriveConnectionStatus('closed', 10)).toBe('DISCONNECTED');
    expect(deriveConnectionStatus('idle', null)).toBe('NOT_CONFIGURED');
  });

  it('only lets the virtual farm move on current data', () => {
    expect(['CONNECTED', 'DELAYED', 'STALE', 'RECONNECTING', 'WAITING'].map((s) => isDataCurrent(s as never))).toEqual([true, false, false, false, false]);
  });
});

describe('telemetry session', () => {
  it('ages into stale data but keeps the last reading and its source', () => {
    const { session, live } = openLive();
    expect(session.status()).toBe('WAITING');
    live.send({ seq: 1 });
    expect(session.status()).toBe('CONNECTED');
    time += 2000;
    expect(session.snapshot()).toMatchObject({ status: 'STALE', source: 'LIVE', ageMs: 2000, sample: { packet: { ldr: [850, 320, 790, 310] } } });
  });

  it('counts an invalid packet and keeps the last valid one', () => {
    const { session, live } = openLive();
    live.send({ seq: 1 });
    live.send({ seq: 2, ldr: [9999, 0, 0, 0] });
    live.send('garbage');
    expect(session.snapshot()).toMatchObject({ counters: { accepted: 1, invalid: 2 }, lastRejection: { reason: 'invalid-json' }, sample: { packet: { seq: 1 } } });
    expect(session.history.size).toBe(1);
  });

  it('ignores duplicates, counts losses and restarts, and breaks the chart line', () => {
    const { session, live } = openLive();
    live.send({ seq: 1 });
    live.send({ seq: 1 });
    live.send({ seq: 5 });
    live.send({ boot: 'b', seq: 1 });
    expect(session.snapshot().counters).toEqual({ accepted: 3, invalid: 0, duplicates: 1, outOfOrder: 0, lost: 3, restarts: 1 });
    expect(session.history.toColumns(0).channels[0]).toEqual([850, null, 850, null, 850]);
  });

  it('does not treat packets sent while disconnected as lost', () => {
    const { session, live } = openLive();
    live.send({ seq: 1 });
    live.handlers?.onLink('reconnecting', { attempt: 1 });
    live.handlers?.onLink('open');
    expect(session.status()).toBe('WAITING');
    live.send({ seq: 400, up: 30_000 });
    expect(session.snapshot().counters.lost).toBe(0);
  });

  it('never falls back to another source when the link drops', () => {
    const { session, live } = openLive();
    live.send({ seq: 1 });
    live.handlers?.onLink('reconnecting', { attempt: 3 });
    time += 3_600_000;
    expect(session.snapshot()).toMatchObject({ source: 'LIVE', status: 'RECONNECTING', sample: { source: 'LIVE' } });
  });

  it('drops old readings and late callbacks when the user changes the source', () => {
    const { session, live } = openLive();
    live.send({ seq: 1 });
    const simulation = new ManualTransport('SIMULATION');
    session.use(simulation);
    expect(live.stopped).toBe(true);
    live.send({ seq: 2 });
    expect(session.snapshot()).toMatchObject({ source: 'SIMULATION', sample: null, counters: { accepted: 0 } });
    expect(session.history.size).toBe(0);
  });
});

describe('simulated source', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('uses the shared path and is always labelled SIMULATION', () => {
    const session = new TelemetrySession(() => Date.now());
    session.use(new SimulatedTransport(() => 'left'));
    vi.advanceTimersByTime(1000);
    const { sample, counters, status } = session.snapshot();
    expect(sample?.source).toBe('SIMULATION');
    expect(sample?.analysis.error?.h).toBeLessThan(-0.2);
    expect(counters).toMatchObject({ accepted: 20, invalid: 0, lost: 0 });
    expect(status).toBe('CONNECTED');
    session.use(null);
  });

  it('walks through stale, reconnecting and recovered in the connection loss scenario', () => {
    const session = new TelemetrySession(() => Date.now());
    session.use(new SimulatedTransport(() => 'connection-loss'));
    const seen = new Set<string>();
    for (let i = 0; i < 320; i += 1) { vi.advanceTimersByTime(50); seen.add(session.status()); expect(session.snapshot().source).toBe('SIMULATION'); }
    expect([...seen]).toEqual(['CONNECTED', 'DELAYED', 'STALE', 'RECONNECTING']);
    expect(session.status()).toBe('CONNECTED');
    session.use(null);
  });
});

describe('telemetry history', () => {
  it('stays within its capacity and returns the newest samples in order', () => {
    const history = new TelemetryHistory(3);
    for (let i = 1; i <= 100; i += 1) history.push(i, [i, i, null, i]);
    expect(history.size).toBe(3);
    expect(history.toColumns(0)).toEqual({ time: [98, 99, 100], channels: [[98, 99, 100], [98, 99, 100], [null, null, null], [98, 99, 100]] });
    expect(history.toColumns(100).time).toEqual([100]);
  });
});
