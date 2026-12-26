import { LDR_CHANNELS } from '../../core/protocol/schema';
import { isDataCurrent } from '../../core/session/connectionStatus';
import { useAppStore } from '../../state/appStore';
import { formatBytes, formatCompact } from '../../ui/format';
import { GlassCard } from '../../ui/GlassCard';
import styles from './DataStreamCard.module.css';
import { useRecorder } from './useRecorder';

const SECONDS_PER_DAY = 86_400;

function Figure({ label, value, note, detail, title }: { label: string; value: string; note: string; detail?: string; title: string }) {
  return (
    <div title={title}>
      <dt>{label}</dt>
      <dd>
        <strong>{value}</strong>
        <span>
          {note}
          {detail && <em>{detail}</em>}
        </span>
      </dd>
    </div>
  );
}

/** What arrived since the source was chosen, and what the same stream would add up to in a day. */
export function DataStreamCard() {
  const { packets, sensorValues, packetBytes, rejected } = useRecorder((recorder) => recorder.summary());
  const rate = useAppStore(({ telemetry: { status, packetRate } }) => (isDataCurrent(status) ? packetRate : null));
  const delivering = useAppStore(({ telemetry: { status, sample } }) => (isDataCurrent(status) ? (sample?.packet.ldr.filter((value) => value !== null).length ?? 0) : 0));
  const perPacket = packets > 0 ? sensorValues / packets : null;
  const daily = rate === null || packetBytes === null || perPacket === null ? null : { bytes: rate * packetBytes * SECONDS_PER_DAY, values: rate * perPacket * SECONDS_PER_DAY };
  return (
    <GlassCard title="Data stream" aside={<span className={styles.aside}>Counted in this session</span>}>
      <dl className={styles.figures} data-testid="data-stream">
        <Figure label="Packets" value={packets.toLocaleString('en')} note={`${rejected.toLocaleString('en')} rejected`} title="Telemetry packets received in this session" />
        <Figure label="Sensor values" value={sensorValues.toLocaleString('en')} note="Processed" title="Valid sensor readings inside the received packets" />
        <Figure
          label="Data rate"
          value={rate === null || packetBytes === null ? '—' : `${formatBytes(rate * packetBytes)}/s`}
          note={rate === null || perPacket === null ? 'No current data' : `${Math.round(rate * perPacket)} values/s`}
          title="Size of the telemetry messages. Network overhead is not included."
        />
        <Figure label="Sensors" value={`${delivering} of ${LDR_CHANNELS.length}`} note={delivering === LDR_CHANNELS.length ? 'Delivering' : delivering === 0 ? 'No data' : 'Incomplete'} title="Sensors with a current reading" />
        <Figure
          label="Daily volume"
          value={daily === null ? '—' : formatBytes(daily.bytes)}
          note="Theoretical"
          {...(daily && { detail: `, ${formatCompact(daily.values)} values` })}
          title="Projection, not a measurement: 24 hours at the current rate and mean packet size, without compression"
        />
      </dl>
    </GlassCard>
  );
}
