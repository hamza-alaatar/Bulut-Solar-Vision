export interface TableColumns {
  time: number[];
  /** One list per requested column. Null marks a missing value. */
  values: (number | null)[][];
}

/** Fixed-size table of numbers over time. Memory use never grows, whatever the session length. */
export class RingTable<Key extends string> {
  private readonly time: Float64Array;
  private readonly gaps: Uint8Array;
  private readonly columns: Record<Key, Float64Array>;
  private head = 0;
  private count = 0;
  /** Rows ever written. Gives every row a fixed number, so thinned out charts do not flicker while they scroll. */
  private written = 0;

  constructor(
    readonly keys: readonly Key[],
    readonly capacity: number,
  ) {
    this.time = new Float64Array(capacity);
    this.gaps = new Uint8Array(capacity);
    this.columns = Object.fromEntries(keys.map((key) => [key, new Float64Array(capacity)])) as Record<Key, Float64Array>;
  }

  get size(): number {
    return this.count;
  }

  push(timeMs: number, row: Record<Key, number | null>): void {
    this.write(timeMs, row, 0);
  }

  /** Breaks the lines of a chart, so missing data is never drawn as a straight segment. */
  pushGap(timeMs: number): void {
    this.write(timeMs, null, 1);
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
  }

  /**
   * Rows newer than `sinceMs`, oldest first. With more than `maxRows` of them,
   * every nth real row is returned. Values are never averaged or invented.
   */
  read(keys: readonly Key[], sinceMs = -Infinity, maxRows = Infinity): TableColumns {
    const start = (this.head - this.count + this.capacity) % this.capacity;
    let first = 0;
    while (first < this.count && (this.time[(start + first) % this.capacity] as number) < sinceMs) first += 1;
    const step = Math.max(1, Math.ceil((this.count - first) / maxRows));
    const result: TableColumns = { time: [], values: keys.map(() => []) };
    for (let n = first; n < this.count; n += 1) {
      const i = (start + n) % this.capacity;
      if (step > 1 && (this.written - this.count + n) % step !== 0 && this.gaps[i] === 0) continue;
      result.time.push(this.time[i] as number);
      keys.forEach((key, k) => {
        const value = this.columns[key][i] as number;
        result.values[k]?.push(Number.isNaN(value) ? null : value);
      });
    }
    return result;
  }

  private write(timeMs: number, row: Record<Key, number | null> | null, gap: 0 | 1): void {
    this.time[this.head] = timeMs;
    this.gaps[this.head] = gap;
    for (const key of this.keys) this.columns[key][this.head] = row?.[key] ?? Number.NaN;
    this.head = (this.head + 1) % this.capacity;
    this.count = Math.min(this.count + 1, this.capacity);
    this.written += 1;
  }
}
