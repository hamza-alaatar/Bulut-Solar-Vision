import type { PlotColumns } from '../../ui/TimePlot';

/**
 * Azimuths run from -180° to 180°, and both are north. A turn across north would
 * be drawn as a line through the whole chart, so the line is interrupted there.
 */
export function breakAtSeam({ time, values }: PlotColumns): PlotColumns {
  const at: number[] = [];
  const out: (number | null)[][] = values.map(() => []);
  time.forEach((now, row) => {
    const jumps = values.map((column) => {
      const [before, after] = [column[row - 1], column[row]];
      return before != null && after != null && Math.abs(after - before) > 180;
    });
    if (jumps.includes(true)) {
      at.push(now);
      values.forEach((column, i) => out[i]?.push(jumps[i] ? null : (column[row] ?? null)));
    }
    at.push(now);
    values.forEach((column, i) => out[i]?.push(column[row] ?? null));
  });
  return { time: at, values: out };
}
