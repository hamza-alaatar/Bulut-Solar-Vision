import { useState } from 'react';
import { LDR_CHANNELS } from '../../core/protocol/schema';
import { isDataCurrent } from '../../core/session/connectionStatus';
import { useAppStore } from '../../state/appStore';
import { recordCalibration } from '../../state/settings';
import { Warning } from '../../ui/controls';
import { GlassCard } from '../../ui/GlassCard';
import styles from './CalibrationCard.module.css';

/**
 * Relative calibration: makes the four sensors comparable with each other. It
 * does not turn readings into lux or irradiance.
 */
export function CalibrationCard({ className }: { className?: string | undefined }) {
  const settings = useAppStore((state) => state.settings);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const sample = useAppStore((state) => state.telemetry.sample);
  const current = useAppStore((state) => isDataCurrent(state.telemetry.status));
  const [error, setError] = useState<string | null>(null);
  const recorded = settings.calibration?.source === settings.source ? settings.calibration : null;

  const record = (point: 'dark' | 'reference') => {
    const result = recordCalibration(settings, point, current ? (sample?.packet.ldr ?? []) : []);
    setError(result.ok ? null : result.error);
    if (result.ok) updateSettings({ calibration: result.calibration });
  };

  return (
    <GlassCard title="Relative calibration" aside={<span className={styles.aside}>{recorded ? `Recorded from ${settings.source === 'LIVE' ? 'the live device' : 'the simulation'}` : 'Not calibrated'}</span>} className={className}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Sensor</th>
            <th scope="col">Dark</th>
            <th scope="col">Reference</th>
            <th scope="col">Relative level</th>
          </tr>
        </thead>
        <tbody>
          {LDR_CHANNELS.map(({ id }, i) => {
            const level = sample?.analysis.normalized[i] ?? null;
            return (
              <tr key={id}>
                <th scope="row">
                  <i style={{ background: `var(--ldr-${i + 1})` }} aria-hidden="true" />
                  {id}
                </th>
                <td>{recorded?.dark?.[i] ?? '—'}</td>
                <td>{recorded?.reference?.[i] ?? '—'}</td>
                <td>{level === null ? '—' : `${Math.round(level * 100)}%`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className={styles.actions}>
        <button type="button" className="button" disabled={!current} onClick={() => record('dark')}>
          Record dark
        </button>
        <button type="button" className="button" disabled={!current} onClick={() => record('reference')}>
          Record reference
        </button>
        <button
          type="button"
          className="button"
          disabled={!recorded}
          onClick={() => {
            setError(null);
            updateSettings({ calibration: null });
          }}
        >
          Clear
        </button>
      </div>
      {error ? <Warning>{error}</Warning> : <p className={styles.hint}>Cover all four sensors for dark. Light them evenly for reference.</p>}
    </GlassCard>
  );
}
