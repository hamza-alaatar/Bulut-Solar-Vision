import type { Transport, TransportHandlers } from './types';

export const RECONNECT = { baseMs: 500, maxMs: 8000, jitter: 0.2 } as const;
export const CONNECT_TIMEOUT_MS = 5000;
/** An open socket that stays silent this long is treated as dead (for example, power was cut). */
export const SILENCE_TIMEOUT_MS = 5000;
const SILENCE_CHECK_MS = 1000;

/** Delay before reconnect attempt 1, 2, 3...: 0.5, 1, 2, 4, 8, 8 s, each +/-20 %. */
export function reconnectDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(RECONNECT.maxMs, RECONNECT.baseMs * 2 ** Math.max(0, attempt - 1));
  return Math.round(base * (1 + RECONNECT.jitter * (random() * 2 - 1)));
}

type SocketFactory = (url: string) => WebSocket;

/** Read-only WebSocket client with automatic reconnection. */
export class WebSocketTransport implements Transport {
  readonly source = 'LIVE' as const;
  private handlers: TransportHandlers | null = null;
  private socket: WebSocket | null = null;
  private attempt = 0;
  private lastActivity = 0;
  private connectTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private silenceTimer: ReturnType<typeof setInterval> | undefined;

  constructor(
    readonly url: string,
    private readonly createSocket: SocketFactory = (target) => new WebSocket(target),
    private readonly now: () => number = () => performance.now(),
  ) {}

  start(handlers: TransportHandlers): void {
    this.stop();
    this.handlers = handlers;
    this.attempt = 0;
    handlers.onLink('connecting');
    this.connect();
  }

  stop(): void {
    this.handlers = null;
    clearTimeout(this.retryTimer);
    this.releaseSocket();
  }

  private connect(): void {
    let socket: WebSocket;
    try {
      socket = this.createSocket(this.url);
    } catch (error) {
      this.scheduleReconnect(error instanceof Error ? error.message : 'Could not open the socket');
      return;
    }
    this.socket = socket;
    this.connectTimer = setTimeout(() => this.scheduleReconnect('Connection timed out'), CONNECT_TIMEOUT_MS);

    socket.onopen = () => {
      clearTimeout(this.connectTimer);
      this.lastActivity = this.now();
      this.silenceTimer = setInterval(() => {
        if (this.now() - this.lastActivity >= SILENCE_TIMEOUT_MS) this.scheduleReconnect('No data from the device');
      }, SILENCE_CHECK_MS);
      this.handlers?.onLink('open');
    };
    socket.onmessage = (event: MessageEvent<unknown>) => {
      // Reset the back-off on data, not on open: a device that accepts and then
      // drops connections must not be hammered every 500 ms.
      this.attempt = 0;
      this.lastActivity = this.now();
      this.handlers?.onMessage(event.data);
    };
    socket.onclose = () => this.scheduleReconnect('Connection closed');
  }

  private scheduleReconnect(reason: string): void {
    this.releaseSocket();
    if (!this.handlers) return;
    this.attempt += 1;
    this.handlers.onLink('reconnecting', { attempt: this.attempt, reason });
    this.retryTimer = setTimeout(() => this.connect(), reconnectDelay(this.attempt));
  }

  private releaseSocket(): void {
    clearTimeout(this.connectTimer);
    clearInterval(this.silenceTimer);
    const socket = this.socket;
    if (!socket) return;
    this.socket = null;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onclose = null;
    socket.close();
  }
}
