import { REPOSITORY_URL } from '../../edition';
import { GlassCard } from '../../ui/GlassCard';
import guide from '../connection/GuideCard.module.css';
import styles from './DemoConnection.module.css';

/** Stands where the local application asks for the address of the device. */
export function DemoSourceCard() {
  return (
    <GlassCard title="Connection">
      <dl className={styles.source}>
        <div>
          <dt>Data source</dt>
          <dd>Simulation</dd>
        </div>
        <div>
          <dt>Live device</dt>
          <dd>Local application only</dd>
        </div>
      </dl>
      <p className={styles.text}>
        This public demo creates all readings in your browser. It does not connect to an ESP32 and does not search your network. Readings, angles and power values are simulated or calculated, never measured.
      </p>
    </GlassCard>
  );
}

const STEPS = [
  { title: 'Get the project', text: 'Clone the repository and run start.cmd. It needs Node.js 26 and opens the application on your own computer.', link: 'Quick start', anchor: '#quick-start' },
  { title: 'Build the sensor node', text: 'An ESP32, four LDRs and four 10 kΩ resistors. The servo is optional.', link: 'Parts and wiring', anchor: '#hardware' },
  { title: 'Upload the firmware', text: 'Enter your own Wi-Fi details in a file that stays on your computer, then upload the sketch.', link: 'Firmware', anchor: '#firmware' },
  { title: 'Switch to LIVE', text: 'Enter the address of the ESP32 under Configuration, Connection. The same farm then follows real light.', link: null, anchor: null },
] as const;

export function DemoHardwareCard() {
  return (
    <GlassCard title="Use it with real sensors">
      <ol className={guide.steps}>
        {STEPS.map(({ title, text, link, anchor }) => (
          <li key={title}>
            <strong>{title}</strong>
            <p>
              {text}{' '}
              {link && (
                <a className={styles.link} href={`${REPOSITORY_URL}${anchor}`}>
                  {link}
                </a>
              )}
            </p>
          </li>
        ))}
      </ol>
      <a className={`button ${styles.repository}`} data-primary="true" href={REPOSITORY_URL}>
        Open the project on GitHub
      </a>
    </GlassCard>
  );
}
