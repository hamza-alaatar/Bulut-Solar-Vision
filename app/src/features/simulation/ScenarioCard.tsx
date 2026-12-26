import { LDR_CHANNELS } from '../../core/protocol/schema';
import { SCENARIOS, hasSun, type ScenarioId } from '../../simulation/scenarios';
import { SUN_MODES } from '../../simulation/virtualSun';
import { useAppStore } from '../../state/appStore';
import { Segmented, Slider } from '../../ui/controls';
import { formatAngle, formatHeading } from '../../ui/format';
import { GlassCard } from '../../ui/GlassCard';
import { Icon } from '../../ui/Icon';
import { placeLight } from './placeLight';
import styles from './simulation.module.css';

const SUN_OPTIONS = SUN_MODES.filter(({ id }) => id !== 'custom').map(({ id, label }) => ({ id, name: label, label: id === 'orbit' ? label : label.charAt(0) }));
const SENSOR_OPTIONS = LDR_CHANNELS.map(({ id }, index) => ({ id: index, name: `Cover ${id}`, label: id.slice(-1) }));

/** These explain one effect on the sensors, so they start with a light that stands still straight ahead. */
const STILL_LIGHT: readonly ScenarioId[] = ['shading', 'obstruction'];

function Scenarios({ ids, compact = false }: { ids: readonly ScenarioId[]; compact?: boolean }) {
  const scenario = useAppStore((state) => state.settings.scenario);
  const updateSettings = useAppStore((state) => state.updateSettings);
  return (
    <div className={compact ? styles.sides : styles.scenarios} role="radiogroup" aria-label={compact ? 'Light on one side of the sensors' : 'Simulation scenario'}>
      {SCENARIOS.filter(({ id }) => ids.includes(id)).map(({ id, label, short, hint }) => (
        <label key={id} title={hint}>
          <input type="radio" name="scenario" aria-label={label} checked={id === scenario} onChange={() => updateSettings(STILL_LIGHT.includes(id) ? { scenario: id, sunMode: 'south' } : { scenario: id })} />
          <Icon name={id} size={compact ? 14 : 17} />
          {short}
        </label>
      ))}
    </div>
  );
}

/** The one choice that belongs to the current scenario. */
function ScenarioOption() {
  const { scenario, sunMode, coveredSensor } = useAppStore((state) => state.settings);
  const clock = useAppStore((state) => state.light.clock);
  const updateSettings = useAppStore((state) => state.updateSettings);
  if (scenario === 'day') return <span className={styles.clock}>{clock ? <><strong>{clock}</strong> simulated</> : 'Night'}</span>;
  if (scenario === 'obstruction') return <Segmented label="Covered sensor" options={SENSOR_OPTIONS} value={coveredSensor} onChange={(value) => updateSettings({ coveredSensor: value })} />;
  if (hasSun(scenario)) return <Segmented label="Sun position" options={SUN_OPTIONS} value={sunMode} onChange={(value) => updateSettings({ sunMode: value })} />;
  return <span className={styles.clock}>{SCENARIOS.find(({ id }) => id === scenario)?.label}</span>;
}

const FEATURED: readonly ScenarioId[] = ['day', 'sun', 'clouds', 'shading', 'obstruction', 'low-light', 'saturation', 'connection-loss', 'balanced'];
/** Relative to the labels of the sensors, whichever way the board is mounted. */
const SIDES: readonly ScenarioId[] = ['left', 'right', 'above', 'below'];

/** The most useful scenarios, for the Overview. */
export function ScenarioCard({ className }: { className?: string | undefined }) {
  return (
    <GlassCard title="Simulated light" aside={<ScenarioOption />} className={`${styles.card} ${className ?? ''}`}>
      <Scenarios ids={FEATURED} />
    </GlassCard>
  );
}

/** Every scenario and the exact position of the light. */
export function LightCard() {
  const scenario = useAppStore((state) => state.settings.scenario);
  const chosen = useAppStore((state) => state.settings.sunMode === 'custom');
  const { lightAzimuth, lightElevation } = useAppStore((state) => state.settings);
  const sun = useAppStore((state) => state.light.sun);
  const { az, el } = !chosen && sun ? sun : { az: lightAzimuth, el: lightElevation };
  return (
    <GlassCard title="Simulated light" aside={<ScenarioOption />} className={styles.card}>
      <Scenarios ids={FEATURED} />
      <Scenarios ids={SIDES} compact />
      <p className={styles.hint}>{SCENARIOS.find(({ id }) => id === scenario)?.hint}</p>
      <div className={styles.position}>
        <Slider label="Light direction" value={Math.round(az)} min={-180} max={180} step={1} format={formatHeading} scale={['N', 'E', 'S', 'W', 'N']} onChange={(value) => placeLight({ az: value })} />
        <Slider label="Light height" value={Math.round(el)} min={5} max={85} step={1} format={formatAngle} onChange={(value) => placeLight({ el: value })} />
      </div>
    </GlassCard>
  );
}
