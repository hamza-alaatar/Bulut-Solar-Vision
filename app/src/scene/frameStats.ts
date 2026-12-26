export interface FrameStats {
  fps: number;
  /** 95th percentile of the time between frames. */
  p95Ms: number;
  drawCalls: number;
  triangles: number;
}

/** Collects the time between frames and summarises it once per second. */
export class FrameMeter {
  private readonly frames: number[] = [];
  private elapsed = 0;

  /** @returns a summary once per second, otherwise null. */
  add(deltaSeconds: number, info: { calls: number; triangles: number }): FrameStats | null {
    this.frames.push(deltaSeconds * 1000);
    this.elapsed += deltaSeconds;
    if (this.elapsed < 1) return null;
    const sorted = this.frames.toSorted((a, b) => a - b);
    const stats: FrameStats = {
      fps: this.frames.length / this.elapsed,
      p95Ms: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0,
      drawCalls: info.calls,
      triangles: info.triangles,
    };
    this.frames.length = 0;
    this.elapsed = 0;
    return stats;
  }
}
