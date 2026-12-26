import { useMemo } from 'react';
import { LDR_MAX } from '../../core/protocol/schema';
import { session } from '../../state/appStore';
import { TimePlot, type PlotHover } from '../../ui/TimePlot';

interface Props {
  /** Channel indexes to draw. */
  channels: readonly number[];
  windowSeconds: number;
  label: string;
  /** Fewer grid lines, for small charts. */
  compact?: boolean;
  onHover: (hover: PlotHover | null) => void;
}

const SCALE = { min: 0, max: LDR_MAX, ticks: [0, 256, 512, 768, 1023] };
const SMALL_SCALE = { min: 0, max: LDR_MAX, ticks: [0, 512, 1023] };

/** The raw readings of some of the four sensors. */
export function SignalPlot({ channels, windowSeconds, label, compact = false, onHover }: Props) {
  const key = channels.join();
  const shown = useMemo(() => key.split(',').map(Number), [key]);
  const colors = useMemo(() => shown.map((index) => `--ldr-${index + 1}`), [shown]);
  const read = (sinceMs: number) => {
    const columns = session.history.toColumns(sinceMs);
    return { time: columns.time, values: shown.map((channel) => columns.channels[channel] ?? []) };
  };
  return <TimePlot colors={colors} read={read} scale={compact ? SMALL_SCALE : SCALE} windowSeconds={windowSeconds} label={label} fill={compact ? '5c' : '2e'} compact={compact} onHover={onHover} />;
}
