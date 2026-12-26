import type { LdrReadings } from '../protocol/schema';

export interface HistoryColumns {
  time: number[];
  /** One list per LDR channel. Null marks a gap. */
  channels: (number | null)[][];
}

/** Fixed-size ring buffer. Memory use never grows, whatever the session length. */
export class TelemetryHistory {
  readonly capacity: number;
  private readonly time: Float64Array;
  private readonly channels: [Float32Array, Float32Array, Float32Array, Float32Array];
  private head = 0;
  private count = 0;

  constructor(capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('capacity must be a positive integer');
    this.capacity = capacity;
    this.time = new Float64Array(capacity);
    this.channels = [
      new Float32Array(capacity),
      new Float32Array(capacity),
      new Float32Array(capacity),
      new Float32Array(capacity),
    ];
  }

  get size(): number {
    return this.count;
  }

  push(timeMs: number, readings: LdrReadings): void {
    this.time[this.head] = timeMs;
    this.channels.forEach((channel, i) => {
      channel[this.head] = readings[i] ?? Number.NaN;
    });
    this.head = (this.head + 1) % this.capacity;
    this.count = Math.min(this.count + 1, this.capacity);
  }

  /** Breaks the chart line, so missing data is never drawn as a straight segment. */
  pushGap(timeMs: number): void {
    this.push(timeMs, [null, null, null, null]);
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
  }

  /** Samples newer than `sinceMs`, oldest first. Missing values are null. */
  toColumns(sinceMs: number): HistoryColumns {
    const columns: HistoryColumns = { time: [], channels: [[], [], [], []] };
    const start = (this.head - this.count + this.capacity) % this.capacity;
    for (let n = 0; n < this.count; n += 1) {
      const i = (start + n) % this.capacity;
      const t = this.time[i] as number;
      if (t < sinceMs) continue;
      columns.time.push(t);
      this.channels.forEach((channel, c) => {
        const value = channel[i] as number;
        columns.channels[c]?.push(Number.isNaN(value) ? null : value);
      });
    }
    return columns;
  }
}
