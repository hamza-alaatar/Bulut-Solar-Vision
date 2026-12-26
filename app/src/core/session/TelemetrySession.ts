import { TelemetryHistory } from '../history/TelemetryHistory';
import { parseDeviceMessage, type ParseFailure } from '../protocol/parse';
import type { Telemetry } from '../protocol/schema';
import {
  DEFAULT_TRACKING_CONFIG,
  INITIAL_TRACKING_STATE,
  analyzeLight,
  type LightAnalysis,
  type TrackingConfig,
} from '../tracking/lightAnalysis';
import type { DataSource, LinkDetail, LinkState, Transport } from '../transport/types';
import { deriveConnectionStatus, isDataCurrent, type ConnectionStatus } from './connectionStatus';
import { checkSequence } from './sequence';

export interface TelemetrySample {
  /** Copied from the transport that delivered the packet. */
  source: DataSource;
  receivedAt: number;
  packet: Telemetry;
  analysis: LightAnalysis;
}

export interface SessionCounters {
  accepted: number;
  invalid: number;
  duplicates: number;
  outOfOrder: number;
  lost: number;
  restarts: number;
}

export interface SessionSnapshot {
  source: DataSource | null;
  status: ConnectionStatus;
  link: LinkDetail;
  sample: TelemetrySample | null;
  ageMs: number | null;
  /** Accepted packets per second over the last few seconds, or null when too few arrived. */
  packetRate: number | null;
  firmware: string | null;
  counters: SessionCounters;
  lastRejection: { reason: ParseFailure; detail: string } | null;
}

export interface Delivery {
  /** Packets missing right before this one. */
  lost: number;
  restarted: boolean;
  /** Size of the message as it arrived. */
  bytes: number;
}

/** Told about every packet of the active source, in order. */
export interface SessionObserver {
  onSample(sample: TelemetrySample, delivery: Delivery): void;
  onRejected(): void;
}

/** 10 minutes at the planned 20 Hz. */
export const HISTORY_CAPACITY = 12_000;
const RATE_WINDOW_MS = 3000;

const emptyCounters = (): SessionCounters => ({
  accepted: 0,
  invalid: 0,
  duplicates: 0,
  outOfOrder: 0,
  lost: 0,
  restarts: 0,
});

/**
 * Owns the one active data source. Every packet, live or simulated, takes the
 * same path: parse, sequence check, light analysis, history.
 */
export class TelemetrySession {
  readonly history = new TelemetryHistory(HISTORY_CAPACITY);
  latest: TelemetrySample | null = null;
  observer: SessionObserver | null = null;

  private transport: Transport | null = null;
  private linkState: LinkState = 'idle';
  private linkDetail: LinkDetail = {};
  private linkHasData = false;
  private arrivals: number[] = [];
  private firmware: string | null = null;
  private counters = emptyCounters();
  private lastRejection: SessionSnapshot['lastRejection'] = null;

  constructor(
    private readonly now: () => number = () => performance.now(),
    private trackingConfig: TrackingConfig = DEFAULT_TRACKING_CONFIG,
  ) {}

  /** Applies new calibration or thresholds, also to the newest sample. */
  configure(config: TrackingConfig): void {
    this.trackingConfig = config;
    if (this.latest) this.latest = { ...this.latest, analysis: analyzeLight(this.latest.packet.ldr, config, this.latest.analysis.state) };
  }

  /**
   * Replaces the data source. All previous readings are dropped, so live and
   * simulated samples never share a chart or a state. Only call this for an
   * explicit user choice; nothing in the session switches sources by itself.
   */
  use(transport: Transport | null): void {
    this.transport?.stop();
    this.transport = transport;
    this.history.clear();
    this.latest = null;
    this.linkState = 'idle';
    this.linkDetail = {};
    this.linkHasData = false;
    this.arrivals = [];
    this.firmware = null;
    this.counters = emptyCounters();
    this.lastRejection = null;

    transport?.start({
      onMessage: (raw) => {
        if (this.transport === transport) this.receive(raw, transport.source);
      },
      onLink: (state, detail = {}) => {
        if (this.transport === transport) this.changeLink(state, detail);
      },
    });
  }

  /** Connection status right now. Cheap enough to call every frame. */
  status(): ConnectionStatus {
    return deriveConnectionStatus(this.linkState, this.linkHasData ? this.ageMs() : null);
  }

  /** The analysis that may move the virtual farm, or null when the data is not current. */
  currentAnalysis(): LightAnalysis | null {
    return isDataCurrent(this.status()) ? (this.latest?.analysis ?? null) : null;
  }

  snapshot(): SessionSnapshot {
    return {
      source: this.transport?.source ?? null,
      status: this.status(),
      link: this.linkDetail,
      sample: this.latest,
      ageMs: this.ageMs(),
      packetRate: this.packetRate(),
      firmware: this.firmware,
      counters: { ...this.counters },
      lastRejection: this.lastRejection,
    };
  }

  private ageMs(): number | null {
    return this.latest ? Math.max(0, this.now() - this.latest.receivedAt) : null;
  }

  private packetRate(): number | null {
    const now = this.now();
    this.arrivals = this.arrivals.filter((time) => now - time <= RATE_WINDOW_MS);
    const first = this.arrivals[0];
    if (first === undefined || first === now || this.arrivals.length < 2) return null;
    return ((this.arrivals.length - 1) * 1000) / (now - first);
  }

  private changeLink(state: LinkState, detail: LinkDetail): void {
    if (this.linkState === 'open' && state !== 'open' && this.linkHasData) this.history.pushGap(this.now());
    this.linkState = state;
    this.linkDetail = detail;
    this.linkHasData = false;
    this.arrivals = [];
  }

  private receive(raw: unknown, source: DataSource): void {
    const result = parseDeviceMessage(raw);
    if (!result.ok) {
      this.counters.invalid += 1;
      this.lastRejection = { reason: result.reason, detail: result.detail };
      this.observer?.onRejected();
      return;
    }
    if (result.message.type === 'hello') {
      this.firmware = result.message.fw;
      return;
    }

    const packet = result.message;
    const verdict = checkSequence(this.latest?.packet ?? null, packet, this.linkHasData);
    if (!verdict.accept) {
      if (verdict.reason === 'duplicate') this.counters.duplicates += 1;
      else this.counters.outOfOrder += 1;
      return;
    }

    const receivedAt = this.now();
    if (verdict.restarted) this.counters.restarts += 1;
    if (verdict.lost > 0) this.counters.lost += verdict.lost;
    if (verdict.restarted || verdict.lost > 0) this.history.pushGap(receivedAt);

    const memory = verdict.restarted ? INITIAL_TRACKING_STATE : (this.latest?.analysis.state ?? INITIAL_TRACKING_STATE);
    this.latest = { source, receivedAt, packet, analysis: analyzeLight(packet.ldr, this.trackingConfig, memory) };
    this.history.push(receivedAt, packet.ldr);
    this.arrivals.push(receivedAt);
    this.counters.accepted += 1;
    this.linkHasData = true;
    this.observer?.onSample(this.latest, { lost: verdict.lost, restarted: verdict.restarted, bytes: typeof raw === 'string' ? raw.length : 0 });
  }
}
