import { useState } from 'react';
import { useAppStore } from '../state/appStore';
import { CONNECTION_LABELS } from './connectionLabels';
import { formatPacketRate } from './format';
import { useFrameLoop } from './motion';
import styles from './StatusBar.module.css';

function formatAge(ms: number | null): string {
  if (ms === null) return '—';
  return ms < 1000 ? `${Math.round(ms / 10) * 10} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
}

const formatClock = (): string => new Date().toLocaleTimeString('en-GB');

/** Local time of this computer. Renders once per second, not once per frame. */
function Clock() {
  const [time, setTime] = useState(formatClock);
  useFrameLoop(() => {
    const now = formatClock();
    if (now !== time) setTime(now);
  });
  return <strong>{time}</strong>;
}

/** Each value selects its own text, so a part only renders again when it reads differently. */
export function StatusBar() {
  const source = useAppStore((state) => state.settings.source);
  const status = useAppStore((state) => state.telemetry.status);
  const attempt = useAppStore((state) => state.telemetry.link.attempt);
  const rate = useAppStore((state) => formatPacketRate(state.telemetry.packetRate));
  const age = useAppStore((state) => formatAge(state.telemetry.ageMs));
  const tracking = useAppStore((state) => state.tracking);
  const faults = useAppStore((state) => state.telemetry.sample?.packet.faults.join(', ').replaceAll('_', ' ') ?? '');
  const { label, tone } = CONNECTION_LABELS[status];

  return (
    <div className={styles.bar} data-covers-scene>
      <span className={styles.source} data-source={source} data-testid="source">
        {source}
      </span>
      <dl>
        <div data-tone={tone} role="status" className={styles.connection}>
          <dt data-testid="connection-detail">
            {source === 'SIMULATION' ? 'Simulated device' : 'ESP32'}
            {status === 'RECONNECTING' && attempt ? `, attempt ${attempt}` : ''}
          </dt>
          <dd>
            <i aria-hidden="true" />
            <strong data-testid="connection">{label}</strong>
          </dd>
        </div>
        {faults !== '' && (
          <div data-tone="warn" className={styles.faults}>
            <dt>Device reports</dt>
            <dd>
              <strong title={faults}>{faults}</strong>
            </dd>
          </div>
        )}
        <div data-tone={tracking.id === 'moving' || tracking.id === 'aligned' ? 'good' : tracking.id === 'on-hold' ? 'warn' : 'idle'} className={styles.tracking}>
          <dt>Tracking</dt>
          <dd>
            <strong data-testid="tracking-word">{tracking.short}</strong>
          </dd>
        </div>
        <div className={styles.rate}>
          <dt>Frequency</dt>
          <dd>
            <strong>{rate}</strong> Hz
          </dd>
        </div>
        <div className={styles.age}>
          <dt>Data age</dt>
          <dd>
            <strong>{age}</strong>
          </dd>
        </div>
        <div className={styles.clock}>
          <dt>Local time</dt>
          <dd>
            <Clock />
          </dd>
        </div>
      </dl>
    </div>
  );
}
