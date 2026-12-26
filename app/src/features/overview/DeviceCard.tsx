import { useAppStore } from '../../state/appStore';
import { GlassCard } from '../../ui/GlassCard';
import { StatList } from '../../ui/StatList';
import { LinkStatus } from '../connection/LinkStatus';
import styles from './DeviceCard.module.css';

/** What the browser currently knows about the real ESP32. */
export function DeviceCard({ className }: { className?: string | undefined }) {
  const address = useAppStore((state) => state.settings.deviceAddress);
  const enabled = useAppStore((state) => state.deviceEnabled);
  const setEnabled = useAppStore((state) => state.setDeviceEnabled);
  const connected = useAppStore((state) => state.telemetry.status === 'CONNECTED');
  const { counters, lastRejection } = useAppStore((state) => state.telemetry);

  const settingsLink = (
    <a className={styles.link} href="#/configuration/connection">
      Connection settings
    </a>
  );

  return (
    <GlassCard title="Live device" aside={settingsLink} className={`${styles.card} ${className ?? ''}`}>
      <LinkStatus most={2} />
      {address !== '' && !enabled && (
        <button type="button" className="button" data-primary onClick={() => setEnabled(true)}>
          Connect
        </button>
      )}
      {connected && (
        <StatList
          testId="device"
          rows={[
            ['Address', address],
            ['Lost packets', counters.lost],
            ['Rejected packets', lastRejection ? `${counters.invalid}, last: ${lastRejection.reason.toLowerCase().replaceAll('_', ' ')}` : counters.invalid],
            ['Device restarts', counters.restarts],
          ]}
        />
      )}
    </GlassCard>
  );
}
