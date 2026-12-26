import { moduleCount, createLayout, FARM_SIZES } from '../../scene/farmLayout';
import { SHOTS } from '../../scene/tour';
import { SCENARIOS } from '../../simulation/scenarios';
import { useAppStore } from '../../state/appStore';
import { CONNECTION_LABELS } from '../../ui/connectionLabels';
import { GlassCard } from '../../ui/GlassCard';
import { Icon } from '../../ui/Icon';
import { TOUCH, useMediaQuery } from '../../ui/useMediaQuery';
import { enterPresentation } from './enterPresentation';
import styles from './PresentationSection.module.css';

const SHORTCUTS = [
  [['P'], 'Enter Presentation, from any page'],
  [['Space'], 'Pause or resume camera motion'],
  [['R'], 'Reset camera to the still overview'],
  [['1', '–', String(SHOTS.length)], 'Fly to a shot'],
  [['←', '→'], 'Previous or next shot'],
  [['Esc'], 'Exit Presentation'],
] as const;

const GESTURES = [
  [['Tap'], 'Show the camera controls and Exit'],
  [['Drag'], 'Turn the camera by hand'],
  [['Pinch'], 'Zoom in or out'],
] as const;

/** What the audience is going to see, in one line. */
function SourceNote() {
  const source = useAppStore((state) => state.settings.source);
  const scenario = useAppStore((state) => state.settings.scenario);
  const status = useAppStore((state) => state.telemetry.status);
  return (
    <dl className={styles.source} data-source={source}>
      <div>
        <dt>Data source</dt>
        <dd data-badge>{source}</dd>
      </div>
      <div>
        <dt>{source === 'LIVE' ? 'ESP32' : 'Scenario'}</dt>
        <dd>{source === 'LIVE' ? CONNECTION_LABELS[status].label : SCENARIOS.find(({ id }) => id === scenario)?.label}</dd>
      </div>
    </dl>
  );
}

export function PresentationSection() {
  const modules = useAppStore((state) => moduleCount(createLayout(FARM_SIZES[state.settings.farmSize])));
  const live = useAppStore((state) => state.settings.source === 'LIVE');
  const touch = useMediaQuery(TOUCH);
  return (
    <div className={styles.layout}>
      <GlassCard title="Cinematic presentation" className={styles.start}>
        <p>
          A full-screen view of the farm with a slowly moving camera. All {modules} virtual modules keep following the {live ? 'readings of the ESP32' : 'simulated light'}.
        </p>
        <SourceNote />
        <button type="button" className="button" data-primary onClick={enterPresentation}>
          <Icon name="presentation" size={19} />
          Enter Presentation
        </button>
        {live && <p className={styles.tip}>For the flashlight demonstration, choose the Sensors shot or reset the camera, then move the light around the four LDRs.</p>}
      </GlassCard>
      <GlassCard title={touch ? 'Touch' : 'Keyboard'}>
        <dl className={styles.keys}>
          {(touch ? GESTURES : SHORTCUTS).map(([keys, text]) => (
            <div key={text}>
              <dt>{keys.map((key) => (key === '–' ? <span key={key}>to</span> : <kbd key={key}>{key}</kbd>))}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </GlassCard>
    </div>
  );
}
