import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseDeviceAddress } from '../../src/core/transport/deviceAddress';
import { CONNECT_TIMEOUT_MS, WebSocketTransport, reconnectDelay } from '../../src/core/transport/WebSocketTransport';

describe('device address', () => {
  it.each([
    ['10.1.2.3', '10.1.2.3'],
    [' ws://10.1.2.3/ws ', '10.1.2.3'],
    ['http://10.1.2.3/api/v1/sensors', '10.1.2.3'],
    ['Tracker.local:8080', 'tracker.local:8080'],
  ])('accepts %s', (input, address) => {
    expect(parseDeviceAddress(input)).toEqual({
      ok: true,
      endpoints: { address, telemetryUrl: `ws://${address}/ws`, diagnosticUrl: `http://${address}/api/v1/sensors` },
    });
  });

  it.each(['', '   ', '10.1.2', '10.1.2.999', '1.2.3.4.5', '10.1.2.3:0', '10.1.2.3:70000', 'user@10.1.2.3', '10.1.2.3/admin', 'bad host', '-x.local', 'wss://10.1.2.3'])(
    'rejects "%s"',
    (input) => expect(parseDeviceAddress(input).ok).toBe(false),
  );
});

class FakeSocket {
  static all: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;
  constructor(readonly url: string) { FakeSocket.all.push(this); }
  close() { this.closed = true; }
}

describe('WebSocket transport', () => {
  beforeEach(() => { vi.useFakeTimers(); FakeSocket.all = []; vi.spyOn(Math, 'random').mockReturnValue(0.5); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  function start() {
    const onLink = vi.fn();
    const onMessage = vi.fn();
    const transport = new WebSocketTransport('ws://device/ws', (url) => new FakeSocket(url) as unknown as WebSocket, () => Date.now());
    transport.start({ onLink, onMessage });
    const socket = () => FakeSocket.all.at(-1) as FakeSocket;
    return { transport, onLink, onMessage, socket };
  }

  it('backs off to 8 s with at most 20 % jitter', () => {
    expect([1, 2, 3, 4, 5, 6, 50].map((n) => reconnectDelay(n, () => 0.5))).toEqual([500, 1000, 2000, 4000, 8000, 8000, 8000]);
    expect([reconnectDelay(1, () => 0), reconnectDelay(1, () => 1)]).toEqual([400, 600]);
  });

  it('reconnects after a drop and only resets the back-off once data arrives', () => {
    const { onLink, socket } = start();
    socket().onopen?.();
    socket().onclose?.();
    expect(onLink).toHaveBeenLastCalledWith('reconnecting', { attempt: 1, reason: 'Connection closed' });
    vi.advanceTimersByTime(500);
    socket().onopen?.();
    socket().onclose?.();
    expect(onLink).toHaveBeenLastCalledWith('reconnecting', { attempt: 2, reason: 'Connection closed' });
    vi.advanceTimersByTime(1000);
    socket().onopen?.();
    socket().onmessage?.({ data: '{}' });
    socket().onclose?.();
    expect(onLink).toHaveBeenLastCalledWith('reconnecting', { attempt: 1, reason: 'Connection closed' });
  });

  it('gives up on a connection attempt that never answers', () => {
    const { onLink, socket } = start();
    const first = socket();
    vi.advanceTimersByTime(CONNECT_TIMEOUT_MS);
    expect(first.closed).toBe(true);
    expect(onLink).toHaveBeenLastCalledWith('reconnecting', { attempt: 1, reason: 'Connection timed out' });
  });

  it('replaces an open socket that has gone silent', () => {
    const { onLink, onMessage, socket } = start();
    const first = socket();
    first.onopen?.();
    vi.advanceTimersByTime(4000);
    first.onmessage?.({ data: 'x' });
    vi.advanceTimersByTime(4000);
    expect(first.closed).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(first.closed).toBe(true);
    expect(onMessage).toHaveBeenCalledWith('x');
    expect(onLink).toHaveBeenLastCalledWith('reconnecting', { attempt: 1, reason: 'No data from the device' });
  });

  it('stops completely', () => {
    const { transport, onLink, socket } = start();
    socket().onopen?.();
    transport.stop();
    onLink.mockClear();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(socket().closed).toBe(true);
    expect(onLink).not.toHaveBeenCalled();
  });

  it('offers no way to send anything to the device', () => {
    const { transport } = start();
    expect('send' in transport).toBe(false);
  });
});
