import { useMemo, useState } from 'react';
import { estimatePower } from '../../core/power/powerModel';
import { recorder, useAppStore } from '../../state/appStore';
import { formatPercent, formatWatts } from '../../ui/format';
import { GlassCard } from '../../ui/GlassCard';
import { TimePlot, type PlotColumns, type PlotHover, type PlotScale } from '../../ui/TimePlot';
import { useRecorder } from '../analytics/useRecorder';
import styles from './PowerComparison.module.css';
import { usePower } from './usePower';

const SERIES = [
  { id: 'panel', name: 'Panel Power', color: '--power-panel' },
  { id: 'predicted', name: 'Predicted Power', color: '--power-predicted' },
] as const;
const COLORS = SERIES.map(({ color }) => color);

/**
 * Both series come from the recorded light, so a new rating redraws the whole
 * session for that panel. Readings without a light level stay a gap.
 */
function readPower(ratedPower: number, sinceMs: number, maxRows?: number): PlotColumns {
  const { time, values } = recorder.samples.read(['illumination'], sinceMs, maxRows);
  const estimates = (values[0] ?? []).map((light) => estimatePower(light, ratedPower));
  return { time, values: [estimates.map((e) => e?.calculated ?? null), estimates.map((e) => e?.predicted ?? null)] };
}

/** Quarter of the rating that the axis ends at, so weak light still fills the chart. */
const axisQuarter = (highest: number, ratedPower: number): number => Math.min(4, Math.max(1, Math.ceil((highest * 1.06 * 4) / ratedPower)));

const watts = (value: number | null | undefined): string => (value == null ? '—' : `${formatWatts(value)} W`);

function Tooltip({ hover }: { hover: PlotHover }) {
  const [calculated, predicted] = hover.values;
  if (calculated == null || predicted == null) return null;
  return (
    <div className={styles.tooltip} data-side={hover.x > 0.72 ? 'left' : 'right'} data-half={hover.x > 0.5 ? 'right' : 'left'} style={{ left: `${hover.x * 100}%` }} role="presentation" data-testid="power-tooltip">
      <p>{hover.secondsAgo === 0 ? 'Now' : `${hover.secondsAgo} s ago`}</p>
      <dl>
        {SERIES.map(({ id, name }, i) => (
          <div key={id} data-power={id}>
            <dt>{name}</dt>
            <dd>{watts(hover.values[i])}</dd>
          </div>
        ))}
        <div>
          <dt>Difference</dt>
          <dd>{watts(calculated - predicted)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <strong>{value}</strong>
        {note && <span>{note}</span>}
      </dd>
    </div>
  );
}

/** The two estimates over time. */
export function PowerComparison() {
  const windowSeconds = useAppStore((state) => state.settings.analyticsWindow);
  const { estimate, ratedPower } = usePower();
  const [hover, setHover] = useState<PlotHover | null>(null);
  const quarter = useRecorder(() => {
    const [calculated = []] = readPower(ratedPower, performance.now() - windowSeconds * 1000, 1200).values;
    return axisQuarter(calculated.reduce<number>((most, value) => Math.max(most, value ?? 0), 0), ratedPower);
  });
  const scale = useMemo<PlotScale>(() => {
    const max = (ratedPower * quarter) / 4;
    return { min: 0, max, ticks: [0, 0.25, 0.5, 0.75, 1].map((share) => share * max), format: (value) => String(Math.round(value)) };
  }, [ratedPower, quarter]);
  const read = useMemo(() => (sinceMs: number, maxRows?: number) => readPower(ratedPower, sinceMs, maxRows), [ratedPower]);
  const latest = [estimate?.calculated, estimate?.predicted];

  return (
    <GlassCard title="Power comparison" aside={<span className={styles.unit}>Watts, model values for one panel</span>} className={styles.card}>
      <div className={styles.body}>
        <div className={styles.chart}>
          <ul className={styles.legend}>
            {SERIES.map(({ id, name, color }, i) => (
              <li key={id} data-testid={`comparison-${id}`}>
                <i style={{ background: `var(${color})` }} aria-hidden="true" />
                {name}
                <strong>{watts(latest[i])}</strong>
              </li>
            ))}
          </ul>
          <div className={styles.plot}>
            <TimePlot colors={COLORS} read={read} scale={scale} windowSeconds={windowSeconds} label="Line chart: Panel Power and Predicted Power in watts" fill="24" sync="analytics" onHover={setHover} />
            {hover && <Tooltip hover={hover} />}
          </div>
        </div>
        <dl className={styles.facts} data-testid="power-facts">
          <Fact label="Relative light intensity" value={estimate ? formatPercent(estimate.light) : '—'} />
          <Fact label="Reference panel capacity" value={`${ratedPower} W`} />
          <Fact label="Power difference" value={watts(estimate?.difference)} note="Between two estimates, not an error" />
        </dl>
      </div>
    </GlassCard>
  );
}
