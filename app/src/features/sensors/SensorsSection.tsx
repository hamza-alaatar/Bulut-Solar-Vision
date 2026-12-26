import { useAppStore } from '../../state/appStore';
import { GlassCard } from '../../ui/GlassCard';
import { BalanceBar } from './BalanceBar';
import { CalibrationCard } from './CalibrationCard';
import { ChannelHistory } from './ChannelHistory';
import { SensorNotice } from './SensorNotice';
import { SensorQuadrants } from './SensorQuadrants';
import styles from './SensorsSection.module.css';
import { SignalChecks } from './SignalChecks';

export function SensorsSection() {
  const seenFrom = useAppStore((state) => (state.settings.sensorView === 'front' ? 'Seen facing the sensors' : 'Seen from behind the sensors'));
  return (
    <div className={styles.layout}>
      <div className={styles.column}>
        <GlassCard title="Light distribution" aside={<span className={styles.aside}>{seenFrom}</span>}>
          <SensorQuadrants large />
          <SensorNotice />
        </GlassCard>
        <GlassCard title="Balance">
          <div className={styles.balance}>
            <section>
              <h3>Horizontal</h3>
              <BalanceBar axis="h" />
            </section>
            <section>
              <h3>Vertical</h3>
              <BalanceBar axis="v" />
            </section>
          </div>
        </GlassCard>
        <GlassCard title="Signal checks">
          <SignalChecks />
        </GlassCard>
      </div>
      <div className={styles.column}>
        <ChannelHistory className={styles.history} />
        <CalibrationCard />
      </div>
    </div>
  );
}
