import { DEFAULT_MOTION_CONFIG, FULL_LIMITS, clampPose, type VirtualPose } from '../../core/tracking/virtualPose';
import { virtualFarm } from '../../scene/virtualFarm';
import { useAppStore } from '../../state/appStore';
import type { Settings } from '../../state/settings';
import { Slider } from '../../ui/controls';
import { formatAngle, formatHeading } from '../../ui/format';
import { GlassCard } from '../../ui/GlassCard';
import { Icon, type IconName } from '../../ui/Icon';
import { DirectionInstrument } from '../direction/DirectionInstrument';
import { LightCard } from '../simulation/ScenarioCard';
import styles from './ControlSection.module.css';
import { MotionSettings } from './MotionSettings';

const MODES: { id: Settings['controlMode']; label: string; text: string; icon: IconName }[] = [
  { id: 'follow', label: 'Follow Light', text: 'The four sensors turn the farm.', icon: 'sun' },
  { id: 'manual', label: 'Manual View', text: 'You turn the farm. Sensors are ignored.', icon: 'hand' },
];

const DIRECTIONS = [
  { label: 'North', az: 180 },
  { label: 'East', az: -90 },
  { label: 'South', az: 0 },
  { label: 'West', az: 90 },
] as const;

const { neutral } = DEFAULT_MOTION_CONFIG;
const [EL_MIN, EL_MAX] = FULL_LIMITS.el;

/** North is both ends of the range. The nearer one avoids a detour around the south. */
const nearestNorth = (): number => (virtualFarm.shown.az < 0 ? -180 : 180);

const manual = (pose: VirtualPose): Partial<Settings> => {
  const { az, el } = clampPose(pose, FULL_LIMITS);
  return { controlMode: 'manual', manualAzimuth: Math.round(az), manualElevation: Math.round(el) };
};

function OrientationCard() {
  const { controlMode, manualAzimuth, manualElevation, source } = useAppStore((state) => state.settings);
  const pose = useAppStore((state) => state.virtualPose);
  const steering = useAppStore((state) => ['moving', 'aligned', 'limit'].includes(state.tracking.id));
  const updateSettings = useAppStore((state) => state.updateSettings);
  const isManual = controlMode === 'manual';
  const { az, el } = isManual ? { az: manualAzimuth, el: manualElevation } : pose;

  const reset = () => {
    if (isManual) updateSettings(manual(neutral));
    else virtualFarm.recentring = true;
  };

  return (
    <GlassCard title="Virtual orientation" aside={<span className={styles.aside}>All modules together</span>}>
      <div className={styles.modes} role="radiogroup" aria-label="Control mode">
        {MODES.map(({ id, label, text, icon }) => (
          <label key={id}>
            <input
              type="radio"
              name="control-mode"
              aria-label={label}
              checked={controlMode === id}
              // Manual View starts from the orientation on the screen, so nothing jumps.
              onChange={() => updateSettings(id === 'manual' ? manual(virtualFarm.shown) : { controlMode: id })}
            />
            <Icon name={icon} size={20} />
            <span>
              {label}
              <small>{text}</small>
            </span>
          </label>
        ))}
      </div>
      <div className={styles.sliders}>
        <Slider
          label="Virtual azimuth"
          value={Math.round(az)}
          min={-180}
          max={180}
          step={1}
          format={formatHeading}
          scale={['N', 'E', 'S', 'W', 'N']}
          onChange={(value) => updateSettings(manual({ az: value, el }))}
        />
        <Slider
          label="Virtual elevation"
          value={Math.round(el)}
          min={EL_MIN}
          max={EL_MAX}
          step={1}
          format={formatAngle}
          scale={['Upright', 'Flat']}
          onChange={(value) => updateSettings(manual({ az, el: value }))}
        />
      </div>
      <div className={styles.directions} role="group" aria-label="Face a virtual direction">
        {DIRECTIONS.map(({ label, az: direction }) => (
          <button
            key={label}
            type="button"
            className="button"
            data-primary={isManual && Math.abs(manualAzimuth) === Math.abs(direction) && (direction === 180 || manualAzimuth === direction)}
            onClick={() => updateSettings(manual({ az: direction === 180 ? nearestNorth() : direction, el }))}
          >
            {label}
          </button>
        ))}
      </div>
      <button type="button" className="button" disabled={!isManual && steering} onClick={reset}>
        Reset orientation
      </button>
      <p className={styles.note} data-testid="control-note">
        {isManual
          ? `Manual View is on. ${source === 'LIVE' ? 'Live' : 'Simulated'} readings keep arriving but do not move the farm.`
          : steering
            ? 'The light steers the farm. Moving a slider switches to Manual View.'
            : 'No light direction right now. The farm holds its orientation.'}
      </p>
    </GlassCard>
  );
}

export function ControlSection() {
  const simulated = useAppStore((state) => state.settings.source === 'SIMULATION');
  return (
    <div className={styles.layout}>
      <div className={styles.left}>
        <OrientationCard />
        <GlassCard title="Motion">
          <MotionSettings />
        </GlassCard>
      </div>
      <div className={styles.right}>
        {simulated && <LightCard />}
        <DirectionInstrument />
      </div>
    </div>
  );
}
