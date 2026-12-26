import { LDR_CHANNELS } from '../protocol/schema';
import { isDataCurrent, type ConnectionStatus } from '../session/connectionStatus';
import type { Delivery, SessionObserver, TelemetrySample } from '../session/TelemetrySession';
import type { LightQuality } from '../tracking/lightAnalysis';
import { compassPoint, poseDistance, type VirtualPose } from '../tracking/virtualPose';
import type { DataSource } from '../transport/types';
import { RingTable } from './RingTable';

export const SAMPLE_KEYS = ['ldr1', 'ldr2', 'ldr3', 'ldr4', 'illumination', 'horizontal', 'vertical', 'farmAz', 'farmEl', 'lightAz', 'lightEl', 'quality', 'sequence', 'uptime'] as const;
export type SampleKey = (typeof SAMPLE_KEYS)[number];

/** The `quality` column stores the index in this list. */
export const QUALITIES: readonly LightQuality[] = ['OK', 'LOW_LIGHT', 'SATURATED', 'INVALID'];

/** 30 minutes at the planned 20 Hz. */
export const SAMPLE_CAPACITY = 36_000;
/** One hour with one row per second. */
const LINK_CAPACITY = 3600;
const LINK_INTERVAL_MS = 1000;
const MAX_EVENTS = 400;

export type EventKind = 'saturation' | 'low-light' | 'missing' | 'connection' | 'restart' | 'loss' | 'response' | 'note';

export interface SessionEvent {
  id: number;
  kind: EventKind;
  /** Start, on the clock of the session. */
  time: number;
  /** Null for events without a duration, and while the condition lasts. */
  endedAt: number | null;
  /** True while the condition lasts. */
  open: boolean;
  text: string;
}

/** What the application did with a reading. The recorder does not calculate it again. */
export interface SampleContext {
  farm: VirtualPose;
  light: VirtualPose | null;
  /** False in Manual View: the farm does not answer to the light then. */
  following: boolean;
}

export interface SessionSummary {
  source: DataSource | null;
  /** Observed time since the first packet. Pauses after "Disconnect" do not count. */
  durationMs: number;
  /** Share of the observed time with current data, 0 to 1. */
  stability: number | null;
  interruptions: number;
  packets: number;
  /** Valid sensor readings inside those packets. */
  sensorValues: number;
  /** Mean size of a packet as it arrived. */
  packetBytes: number | null;
  lost: number;
  rejected: number;
  restarts: number;
  /** Lost packets as a share of all packets that the device sent on a working link. */
  lossShare: number | null;
  /** Packets per second while data was current. */
  frequency: number | null;
  /** Mean calibrated light level, 0 to 1. Relative, not lux. */
  illumination: number | null;
  /** Share of the readings with a direction in which the farm faced the light. */
  facingShare: number | null;
  responses: number;
  medianResponseMs: number | null;
  lastResponseMs: number | null;
}

/** A condition that returns within this time continues the same event. Noise at a threshold would fill the list otherwise. */
const MERGE_MS = 1500;
/** While the farm turns, the clock starts again when the light moves on by this much. A slow drift does not reset it. */
const LIGHT_MOVED_DEG = 15;
/** The farm needs to turn when it is this far off. Smaller corrections say nothing about the response. */
const SMALLEST_TURN_DEG = 6;
const FACING_DEG = 2;
/** For the share of the time: close enough for an observer. */
const FACING_WIDE_DEG = 5;

const median = (values: readonly number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? (sorted[middle] as number) : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
};

const emptyTotals = () => ({ packets: 0, sensorValues: 0, bytes: 0, lost: 0, rejected: 0, restarts: 0, interruptions: 0, observedMs: 0, currentMs: 0, lit: 0, illumination: 0, withLight: 0, facing: 0 });

/**
 * Keeps what the Analytics page shows and exports. It belongs to one data source
 * at a time: `begin` empties it, so live and simulated values never mix. It only
 * lives in memory and ends with the page.
 */
export class SessionRecorder implements SessionObserver {
  readonly samples = new RingTable(SAMPLE_KEYS, SAMPLE_CAPACITY);
  readonly link = new RingTable(['rate', 'current'], LINK_CAPACITY);
  /** Oldest first. */
  events: SessionEvent[] = [];
  source: DataSource | null = null;
  startedAt: number | null = null;

  private totals = emptyTotals();
  private responses: number[] = [];
  private nextId = 1;
  private readonly conditions = new Map<string, SessionEvent>();
  private lastTick: number | null = null;
  private lastLinkRow = -Infinity;
  /** The turn that is going on: the light direction that started it, and when. */
  private turn: { light: VirtualPose; since: number } | null = null;

  constructor(private readonly context: () => SampleContext) {}

  begin(source: DataSource | null): void {
    this.samples.clear();
    this.link.clear();
    this.events = [];
    this.source = source;
    this.startedAt = null;
    this.totals = emptyTotals();
    this.responses = [];
    this.conditions.clear();
    this.lastTick = null;
    this.lastLinkRow = -Infinity;
    this.turn = null;
  }

  onSample({ packet, analysis, receivedAt: time }: TelemetrySample, { lost, restarted, bytes }: Delivery): void {
    const { totals } = this;
    this.startedAt ??= time;
    if (lost > 0 || restarted) this.samples.pushGap(time);
    totals.packets += 1;
    totals.sensorValues += packet.ldr.filter((value) => value !== null).length;
    totals.bytes += bytes;
    totals.lost += lost;
    if (restarted) {
      totals.restarts += 1;
      this.add('restart', time, 'Device restarted');
    }
    if (lost > 0) this.add('loss', time, `${lost} ${lost === 1 ? 'packet' : 'packets'} lost`);

    const { farm, light, following } = this.context();
    const [ldr1, ldr2, ldr3, ldr4] = packet.ldr;
    const illumination = analysis.averages?.all ?? null;
    this.samples.push(time, {
      ldr1,
      ldr2,
      ldr3,
      ldr4,
      illumination,
      horizontal: analysis.error?.h ?? null,
      vertical: analysis.error?.v ?? null,
      farmAz: farm.az,
      farmEl: farm.el,
      lightAz: light?.az ?? null,
      lightEl: light?.el ?? null,
      quality: QUALITIES.indexOf(analysis.quality),
      sequence: packet.seq,
      uptime: packet.up,
    });
    if (illumination !== null) {
      totals.lit += 1;
      totals.illumination += illumination;
    }

    const names = analysis.saturated.map((i) => LDR_CHANNELS[i]?.id).join(', ');
    const all = analysis.saturated.length === LDR_CHANNELS.length;
    this.condition('saturation', 'saturation', analysis.saturated.length > 0, time, all ? 'All four sensors saturated' : `${names} saturated`);
    this.condition('low-light', 'low-light', analysis.quality === 'LOW_LIGHT', time, 'Too dark to find a direction');
    this.condition('missing', 'missing', analysis.quality === 'INVALID', time, 'Reading missing');
    this.measureResponse(time, farm, following ? light : null);
  }

  onRejected(): void {
    this.totals.rejected += 1;
  }

  /** Call about ten times per second. `paused`: the user closed the connection. */
  tick(time: number, status: ConnectionStatus, rate: number | null, paused = false): void {
    const elapsed = this.lastTick === null ? 0 : Math.max(0, time - this.lastTick);
    this.lastTick = time;
    if (this.startedAt === null || paused) {
      this.condition('connection', 'connection', false, time, '');
      return;
    }
    const current = isDataCurrent(status);
    this.totals.observedMs += elapsed;
    if (current) this.totals.currentMs += elapsed;
    else if (!this.conditions.has('connection')) {
      this.totals.interruptions += 1;
      this.turn = null;
      this.samples.pushGap(time);
    }
    this.condition('connection', 'connection', !current, time, 'No current data');
    if (time - this.lastLinkRow >= LINK_INTERVAL_MS) {
      this.lastLinkRow = time;
      this.link.push(time, { rate: current ? rate : 0, current: current ? 1 : 0 });
    }
  }

  /** Something the user did that explains the curves. */
  note(time: number, text: string): void {
    if (this.startedAt !== null) this.add('note', time, text);
  }

  summary(): SessionSummary {
    const { packets, sensorValues, bytes, lost, rejected, restarts, interruptions, observedMs, currentMs, lit, illumination, withLight, facing } = this.totals;
    return {
      source: this.source,
      durationMs: observedMs,
      stability: observedMs > 0 ? currentMs / observedMs : null,
      interruptions,
      packets,
      sensorValues,
      packetBytes: packets > 0 ? bytes / packets : null,
      lost,
      rejected,
      restarts,
      lossShare: packets > 0 ? lost / (packets + lost) : null,
      // The first second is too short for a rate.
      frequency: currentMs >= 1000 ? (packets * 1000) / currentMs : null,
      illumination: lit > 0 ? illumination / lit : null,
      facingShare: withLight > 0 ? facing / withLight : null,
      responses: this.responses.length,
      medianResponseMs: median(this.responses),
      lastResponseMs: this.responses.at(-1) ?? null,
    };
  }

  /** Share of the readings per virtual compass point. Only readings with a direction count. */
  directions(sinceMs: number): { point: ReturnType<typeof compassPoint>; share: number }[] {
    const { values } = this.samples.read(['lightAz'], sinceMs, 6000);
    const found = (values[0] ?? []).filter((az) => az !== null);
    return (['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const).map((point) => ({
      point,
      share: found.length === 0 ? 0 : found.filter((az) => compassPoint(az) === point).length / found.length,
    }));
  }

  /**
   * Response time: from the last change of the estimated light direction until
   * the farm faces it. It starts when the browser has the reading, so the delay
   * of the sensors and of the network is not part of it.
   */
  private measureResponse(time: number, farm: VirtualPose, light: VirtualPose | null): void {
    if (!light) {
      this.turn = null;
      return;
    }
    const distance = poseDistance(farm, light);
    this.totals.withLight += 1;
    if (distance <= FACING_WIDE_DEG) this.totals.facing += 1;
    if (this.turn ? poseDistance(light, this.turn.light) > LIGHT_MOVED_DEG : distance >= SMALLEST_TURN_DEG) this.turn = { light, since: time };
    if (!this.turn || distance > FACING_DEG) return;
    const duration = time - this.turn.since;
    this.turn = null;
    this.responses = [...this.responses.slice(-199), duration];
    this.add('response', time, `Faced the light from ${compassPoint(light.az)} after ${(duration / 1000).toFixed(1)} s`);
  }

  private condition(key: string, kind: EventKind, active: boolean, time: number, text: string): void {
    const running = this.conditions.get(key);
    if (running && active && running.text === text) return;
    if (running) {
      this.conditions.delete(key);
      this.update(running, { endedAt: time, open: false });
    }
    if (!active) return;
    const previous = this.events.findLast((event) => event.kind === kind);
    if (previous?.text === text && previous.endedAt !== null && time - previous.endedAt < MERGE_MS) {
      this.conditions.set(key, this.update(previous, { endedAt: null, open: true }));
    } else {
      this.conditions.set(key, this.add(kind, time, text, true));
    }
  }

  private add(kind: EventKind, time: number, text: string, open = false): SessionEvent {
    const event: SessionEvent = { id: this.nextId, kind, time, endedAt: null, open, text };
    this.nextId += 1;
    this.events = [...this.events.slice(1 - MAX_EVENTS), event];
    return event;
  }

  /** Events are replaced and not changed, so the interface can compare them. */
  private update(event: SessionEvent, change: Partial<SessionEvent>): SessionEvent {
    const next = { ...event, ...change };
    this.events = this.events.map((other) => (other.id === event.id ? next : other));
    return next;
  }
}
