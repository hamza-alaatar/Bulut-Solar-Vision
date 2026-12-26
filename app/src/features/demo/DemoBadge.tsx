import { REPOSITORY_URL } from '../../edition';
import styles from './DemoBadge.module.css';

/** Always visible in the public demo, so nobody takes its values for measurements. */
export function DemoBadge() {
  return (
    <p className={styles.badge} data-covers-scene data-testid="demo-badge">
      <strong>Interactive Simulation Demo</strong>
      <a href={REPOSITORY_URL}>
        Source code<span className="visually-hidden"> on GitHub</span>
      </a>
    </p>
  );
}
