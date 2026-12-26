import { useState } from 'react';
import type { TableColumns } from '../../core/analytics/RingTable';
import type { SampleKey } from '../../core/analytics/SessionRecorder';
import { LDR_CHANNELS, LDR_MAX } from '../../core/protocol/schema';
import { compassPoint } from '../../core/tracking/virtualPose';
import { recorder, useAppStore } from '../../state/appStore';
import { formatAngle, formatHeading, formatPercent, formatSigned } from '../../ui/format';
import { GlassCard } from '../../ui/GlassCard';
import { TimePlot, type PlotColumns, type PlotHover, type PlotScale } from '../../ui/TimePlot';
import { breakAtSeam } from './breakAtSeam';
import styles from './HistoryCharts.module.css';
import { useRecorder } from './useRecorder';

interface Chart {
  title: string;
  /** What the values are, and what they are not. */
  unit: string;
  names: readonly string[];
  colors: readonly string[];
  scale: PlotScale;
  fill?: string;
  read: (sinceMs: number, maxRows?: number) => PlotColumns;
  format: (value: number) => string;
}

const samples = (...keys: SampleKey[]) => (sinceMs: number, maxRows?: number): TableColumns => recorder.samples.read(keys, sinceMs, maxRows);
const azimuth = samples('farmAz', 'lightAz');
const percent = (value: number): string => formatPercent(value);
const FARM_AND_LIGHT = { names: ['Virtual farm', 'Estimated light'], colors: ['--chart-farm', '--chart-light'] } as const;

const CHARTS: readonly Chart[] = [
  {
    title: 'Light sensors',
    unit: 'Raw ADC, 0 to 1023',
    names: LDR_CHANNELS.map(({ id }) => id.slice(-2)),
    colors: ['--ldr-1', '--ldr-2', '--ldr-3', '--ldr-4'],
    scale: { min: 0, max: LDR_MAX, ticks: [0, 512, 1023] },
    read: samples('ldr1', 'ldr2', 'ldr3', 'ldr4'),
    format: String,
  },
  {
    title: 'Relative illumination',
    unit: 'Mean, not lux',
    names: ['Mean'],
    colors: ['--chart-light'],
    scale: { min: 0, max: 1, ticks: [0, 0.5, 1], format: percent },
    fill: '3c',
    read: samples('illumination'),
    format: percent,
  },
  {
    title: 'Imbalance',
    unit: 'Above 0: right or top brighter',
    names: ['Horizontal', 'Vertical'],
    colors: ['--chart-horizontal', '--chart-vertical'],
    scale: { min: -1, max: 1, ticks: [-1, 0, 1], format: (value) => (value > 0 ? `+${value}` : String(value)) },
    read: samples('horizontal', 'vertical'),
    format: formatSigned,
  },
  {
    title: 'Telemetry frequency',
    unit: 'Packets/s',
    names: ['Received'],
    colors: ['--chart-link'],
    scale: { min: 0, max: 30, ticks: [0, 10, 20, 30] },
    fill: '3c',
    read: (sinceMs, maxRows) => recorder.link.read(['rate'], sinceMs, maxRows),
    format: (value) => `${value.toFixed(1)} Hz`,
  },
  {
    title: 'Azimuth',
    unit: 'Virtual compass',
    ...FARM_AND_LIGHT,
    scale: { min: -180, max: 180, ticks: [-180, -90, 0, 90, 180], format: compassPoint },
    read: (sinceMs, maxRows) => breakAtSeam(azimuth(sinceMs, maxRows)),
    format: formatHeading,
  },
  {
    title: 'Elevation',
    unit: '0° upright, 90° flat',
    ...FARM_AND_LIGHT,
    scale: { min: 0, max: 90, ticks: [0, 45, 90], format: formatAngle },
    read: samples('farmEl', 'lightEl'),
    format: formatAngle,
  },
];

function HistoryChart({ chart }: { chart: Chart }) {
  const { title, unit, names, colors, scale, fill, read, format } = chart;
  const windowSeconds = useAppStore((state) => state.settings.analyticsWindow);
  const [hover, setHover] = useState<PlotHover | null>(null);
  const latest = useRecorder(() => read(performance.now() - 1500).values.map((values) => values.at(-1) ?? null));
  const values = hover?.values ?? latest;
  return (
    <GlassCard title={title} aside={<span className={styles.unit}>{hover ? (hover.secondsAgo === 0 ? 'now' : `${hover.secondsAgo} s ago`) : unit}</span>} className={styles.card}>
      <ul className={styles.legend}>
        {names.map((name, i) => (
          <li key={name}>
            <i style={{ background: `var(${colors[i]})` }} aria-hidden="true" />
            {name}
            <strong>{values[i] == null ? '—' : format(values[i])}</strong>
          </li>
        ))}
      </ul>
      <TimePlot colors={colors} read={read} scale={scale} windowSeconds={windowSeconds} label={`Line chart: ${title}`} compact sync="analytics" onHover={setHover} {...(fill && { fill })} />
    </GlassCard>
  );
}

/** Six charts over the same time. Pointing at one shows the values of that moment in all of them. */
export function HistoryCharts() {
  return (
    <div className={styles.charts}>
      {CHARTS.map((chart) => (
        <HistoryChart key={chart.title} chart={chart} />
      ))}
    </div>
  );
}
