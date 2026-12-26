import { useAppStore } from '../../state/appStore';
import { GlassCard } from '../../ui/GlassCard';
import { DirectionInstrument } from '../direction/DirectionInstrument';
import { SensorNotice } from '../sensors/SensorNotice';
import { SensorQuadrants } from '../sensors/SensorQuadrants';
import { SignalHistory } from '../sensors/SignalHistory';
import { PowerCards } from '../power/PowerCards';
import { ScenarioCard } from '../simulation/ScenarioCard';
import { DeviceCard } from './DeviceCard';
import styles from './OverviewSection.module.css';
import { Readouts } from './Readouts';

export function OverviewSection() {
  const source = useAppStore((state) => state.settings.source);
  return (
    <div className={styles.layout}>
      <div className={styles.left}>
        <Readouts />
        <GlassCard title="Light sensors" aside={<span className={styles.unit}>Raw ADC, 0 to 1023</span>}>
          <SensorQuadrants />
          <SensorNotice />
        </GlassCard>
      </div>
      <PowerCards className={styles.power} />
      <DirectionInstrument className={styles.direction} />
      <SignalHistory className={styles.signals} />
      {source === 'SIMULATION' ? <ScenarioCard className={styles.source} /> : <DeviceCard className={styles.source} />}
    </div>
  );
}
