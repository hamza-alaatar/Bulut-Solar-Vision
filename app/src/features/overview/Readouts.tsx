import { LDR_MAX } from '../../core/protocol/schema';
import { isDataCurrent } from '../../core/session/connectionStatus';
import type { LightQuality } from '../../core/tracking/lightAnalysis';
import type { TrackingStateId } from '../../core/tracking/trackingState';
import { useAppStore } from '../../state/appStore';
import { AnimatedNumber } from '../../ui/AnimatedNumber';
import { Icon, type IconName } from '../../ui/Icon';
import { BalanceBar } from '../sensors/BalanceBar';
import styles from './Readouts.module.css';

const QUALITY_TEXT: Record<LightQuality, string> = { OK: 'Usable', LOW_LIGHT: 'Too dark', SATURATED: 'Saturated', INVALID: 'Incomplete' };
const TRACKING_ICON: Record<TrackingStateId, IconName> = { moving: 'orbit', aligned: 'target', limit: 'horizontal', holding: 'balanced', 'on-hold': 'pause', manual: 'hand' };

function LightLevel() {
  // An old value would look like a current one here, so it disappears with the connection.
  const mean = useAppStore(({ telemetry: { sample, status } }) => {
    const ldr = isDataCurrent(status) ? sample?.packet.ldr : undefined;
    return !ldr || ldr.includes(null) ? null : Math.round((ldr as number[]).reduce((sum, value) => sum + value, 0) / ldr.length);
  });
  const quality = useAppStore(({ telemetry: { sample, status } }) => (isDataCurrent(status) ? (sample?.analysis.quality ?? null) : null));
  return (
    <>
      <p className={styles.value}>
        <AnimatedNumber value={mean} format={(value) => String(Math.round(value))} />
        <span>
          mean <span>ADC</span>
        </span>
      </p>
      <div className={styles.track} data-quality={quality} aria-hidden="true">
        <i style={{ transform: `scaleX(${(mean ?? 0) / LDR_MAX})` }} />
      </div>
      <span className="visually-hidden">{quality && QUALITY_TEXT[quality]}</span>
    </>
  );
}

function TrackingState() {
  const tracking = useAppStore((state) => state.tracking);
  return (
    <p className={styles.tracking} data-state={tracking.id}>
      <Icon name={TRACKING_ICON[tracking.id]} size={18} />
      <span key={tracking.text} data-testid="tracking-state">
        {tracking.text}
      </span>
    </p>
  );
}

/** Compact readouts of values that the application derives from the four readings. */
export function Readouts() {
  return (
    <div className={styles.grid} data-covers-scene data-testid="readouts">
      <section>
        <h2>Light level</h2>
        <LightLevel />
      </section>
      <section>
        <h2>Tracking state</h2>
        <TrackingState />
      </section>
      <section>
        <h2>Horizontal balance</h2>
        <BalanceBar axis="h" />
      </section>
      <section>
        <h2>Vertical balance</h2>
        <BalanceBar axis="v" />
      </section>
    </div>
  );
}
