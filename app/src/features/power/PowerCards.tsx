import type { PowerEstimate, PowerState } from '../../core/power/powerModel';
import { AnimatedNumber } from '../../ui/AnimatedNumber';
import { formatPercent, formatWatts } from '../../ui/format';
import styles from './PowerCards.module.css';
import { usePower } from './usePower';

/** Said instead of the usual note, because the value is missing or only a lower limit. */
const STATE_TEXT: Record<Exclude<PowerState, 'ok'>, string> = {
  limited: 'Sensor at its limit',
  missing: 'Sensor reading missing',
  'no-data': 'No current data',
};

interface CardProps {
  id: 'panel' | 'predicted';
  title: string;
  subtitle: string;
  value: number | null;
  ratedPower: number;
  state: PowerState;
  note: string;
}

function PowerCard({ id, title, subtitle, value, ratedPower, state, note }: CardProps) {
  return (
    <section className={styles.card} data-power={id} data-state={state} data-covers-scene aria-label={title}>
      <h2>{title}</h2>
      <p className={styles.subtitle}>{subtitle}</p>
      <p className={styles.value} data-testid={`power-${id}`}>
        <AnimatedNumber value={value} format={formatWatts} />
        <span>W</span>
      </p>
      <div className={styles.track} aria-hidden="true">
        <i style={{ transform: `scaleX(${value === null ? 0 : value / ratedPower})` }} />
      </div>
      <p className={styles.note}>{state === 'ok' ? note : STATE_TEXT[state]}</p>
    </section>
  );
}

const heatNote = ({ difference }: PowerEstimate): string => `${formatWatts(difference)} W lost to panel heat`;

/** Two estimates for the same virtual reference panel. Neither is an electrical measurement. */
export function PowerCards({ className }: { className?: string | undefined }) {
  const { estimate, state, ratedPower } = usePower();
  const shared = { ratedPower, state };
  return (
    <div className={`${styles.cards} ${className ?? ''}`} title="Model values for one virtual reference panel. No electrical measurement.">
      <PowerCard {...shared} id="panel" title="Panel Power" subtitle="Calculated Output" value={estimate?.calculated ?? null} note={estimate ? `${formatPercent(estimate.light)} of a ${ratedPower} W panel` : ''} />
      <PowerCard {...shared} id="predicted" title="Predicted Power" subtitle="Mathematical Prediction" value={estimate?.predicted ?? null} note={estimate ? heatNote(estimate) : ''} />
    </div>
  );
}
