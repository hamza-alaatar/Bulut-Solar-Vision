import type { CSSProperties } from 'react';
import { LDR_CHANNELS, LDR_MAX } from '../../core/protocol/schema';
import { isDataCurrent } from '../../core/session/connectionStatus';
import { sensorDeviation } from '../../core/tracking/sensorInsight';
import { useAppStore } from '../../state/appStore';
import styles from './SensorQuadrants.module.css';

/** A deviation below this is normal spread between sensors and stays unmarked. */
const NOTABLE = 0.08;

function Deviation({ share }: { share: number }) {
  return (
    <>
      {Math.abs(Math.round(share * 100))}% {share > 0 ? 'above' : 'below'}
      <span> mean</span>
    </>
  );
}

/**
 * The four readings in the positions of the physical sensors. Brighter sensors
 * glow warmer, and the dot in the middle leans towards the light.
 */
export function SensorQuadrants({ large = false }: { large?: boolean }) {
  const sample = useAppStore((state) => state.telemetry.sample);
  const current = useAppStore((state) => isDataCurrent(state.telemetry.status));
  const deviation = sample && sensorDeviation(sample.packet.ldr);
  const error = current ? sample?.analysis.error : null;

  return (
    <div className={styles.quadrants} data-large={large} data-outdated={sample !== null && !current} data-testid="sensor-array">
      {LDR_CHANNELS.map(({ id, position, gpio }, i) => {
        const value = sample?.packet.ldr[i] ?? null;
        const share = deviation?.[i] ?? 0;
        // A reading of 0 is valid in darkness, but it is also what a loose wire looks like.
        const problem = !sample ? null : value === null ? 'No reading' : sample.analysis.saturated.includes(i) ? 'Saturated' : value === 0 ? 'Reads 0' : null;
        const level = (value ?? 0) / LDR_MAX;
        const glow = value === null ? 0 : Math.min(1, level * 0.45 + Math.max(0, share) * 1.3);
        return (
          <div key={id} className={styles.cell} data-side={i % 2 === 0 ? 'left' : 'right'} style={{ '--color': `var(--ldr-${i + 1})`, '--level': level, '--glow': glow } as CSSProperties}>
            <div className={styles.bar} aria-hidden="true">
              <i />
            </div>
            <div>
              <p className={styles.name}>
                {id}
                {large && <span>GPIO {gpio}</span>}
              </p>
              <p className={styles.value} data-testid={`ldr-${i + 1}`}>
                {value ?? '—'}
              </p>
              <p className={styles.state} data-problem={problem !== null}>
                {problem ?? (deviation && Math.abs(share) > NOTABLE && level > 0.04 ? <Deviation share={share} /> : position)}
              </p>
            </div>
          </div>
        );
      })}
      <div className={styles.balance} data-active={!!error} aria-hidden="true">
        <i style={{ transform: `translate(${lean(error?.h)}%, ${-lean(error?.v)}%)` }} />
      </div>
    </div>
  );
}

/** Position of the dot in percent of its own size. Full deflection at an imbalance of 0.6. */
const lean = (error = 0): number => Math.max(-1, Math.min(1, error / 0.6)) * 130;
