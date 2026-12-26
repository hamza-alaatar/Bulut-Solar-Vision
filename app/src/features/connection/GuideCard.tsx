import type { ReactNode } from 'react';
import { useAppStore } from '../../state/appStore';
import { GlassCard } from '../../ui/GlassCard';
import styles from './GuideCard.module.css';

const STEPS: readonly { title: string; text: ReactNode }[] = [
  { title: 'Upload the sketch', text: <>In Arduino IDE, open <code>firmware/sensor_node</code>, choose the board <b>ESP32 Dev Module</b> and its port, then press Upload.</> },
  { title: 'Check the start', text: <>Open the Serial Monitor at <b>115200 baud</b>. It prints <b>WIFI CONNECTED</b>, the IP address and the four LDR values.</> },
  { title: 'Use the same Wi-Fi', text: <>Connect this computer to the network that is named in <code>secrets.h</code>.</> },
  { title: 'Connect', text: <>Compare the address here with the Serial Monitor. The router can change it. Then press Connect.</> },
  { title: 'Check the readings', text: <>The bar at the top shows <b>LIVE</b>, Connected and about 20 Hz. Cover one LDR: only its value should drop.</> },
];

/** Ticks itself off when real readings arrive. */
export function GuideCard() {
  const live = useAppStore((state) => state.settings.source === 'LIVE' && state.telemetry.status === 'CONNECTED');
  return (
    <GlassCard title="Device connection guide" aside={live ? <span className={styles.done}>Readings arrive</span> : undefined}>
      <ol className={styles.steps}>
        {STEPS.map(({ title, text }) => (
          <li key={title}>
            <strong>{title}</strong>
            <p>{text}</p>
          </li>
        ))}
      </ol>
    </GlassCard>
  );
}
