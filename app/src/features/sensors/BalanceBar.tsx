import { useAppStore } from '../../state/appStore';
import { AnimatedNumber } from '../../ui/AnimatedNumber';
import { formatSigned } from '../../ui/format';
import styles from './BalanceBar.module.css';

/** The bar ends at this imbalance, where the direction model reaches its limits. */
const FULL = 0.6;
const WORDS = { h: ['Right brighter', 'Left brighter'], v: ['Top brighter', 'Bottom brighter'] } as const;

/** Difference between two halves of the sensor square. The shaded zone in the middle counts as even light. */
export function BalanceBar({ axis }: { axis: 'h' | 'v' }) {
  const error = useAppStore((state) => (state.tracking.id === 'on-hold' ? null : (state.telemetry.sample?.analysis.error?.[axis] ?? null)));
  const active = useAppStore((state) => state.telemetry.sample?.analysis.state[axis === 'h' ? 'activeH' : 'activeV'] ?? false);
  const deadband = useAppStore((state) => state.settings.deadband);
  const text = error === null ? 'Unknown' : active ? WORDS[axis][error > 0 ? 0 : 1] : 'Even light';
  const reach = Math.min(1, Math.abs(error ?? 0) / FULL);

  return (
    <div className={styles.balance}>
      <p className={styles.value}>
        <AnimatedNumber value={error} format={formatSigned} />
        <span>{text}</span>
      </p>
      <div className={styles.track} data-active={active && error !== null} aria-hidden="true">
        <b style={{ width: `${(deadband / FULL) * 100}%` }} />
        <i style={{ transform: `scaleX(${(error ?? 0) < 0 ? -reach : reach})` }} />
      </div>
    </div>
  );
}
