/** Where readings come from. Set by the transport, never by the message content. */
export type DataSource = 'LIVE' | 'SIMULATION';

export type LinkState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface LinkDetail {
  /** Number of the reconnect attempt that is being waited for. */
  attempt?: number;
  reason?: string;
}

export interface TransportHandlers {
  /** Raw, unvalidated data. Validation happens in one place for every source. */
  onMessage(raw: unknown): void;
  onLink(state: LinkState, detail?: LinkDetail): void;
}

/**
 * A one-way source of device messages. There is intentionally no send method:
 * the ESP32 only reports readings and takes no commands. An optional Web Serial
 * transport can implement the same interface later.
 */
export interface Transport {
  readonly source: DataSource;
  start(handlers: TransportHandlers): void;
  stop(): void;
}
