import { DEFAULT_SETTINGS } from '../../state/settings';
import { useAppStore } from '../../state/appStore';
import { Slider } from '../../ui/controls';
import styles from './MotionSettings.module.css';

const { sensitivity, deadband, animationSpeed } = DEFAULT_SETTINGS;

/** How the virtual farm reacts to the readings. Shared by Control and Configuration. */
export function MotionSettings() {
  const settings = useAppStore((state) => state.settings);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const changed = settings.sensitivity !== sensitivity || settings.deadband !== deadband || settings.animationSpeed !== animationSpeed;
  return (
    <div className={styles.settings}>
      <Slider
        label="Tracking sensitivity"
        value={settings.sensitivity}
        min={0.4}
        max={3}
        step={0.1}
        format={(value) => `${value.toFixed(1)}×`}
        onChange={(value) => updateSettings({ sensitivity: Math.round(value * 10) / 10 })}
        hint="Higher values turn further for the same imbalance."
      />
      <Slider
        label="Deadband"
        value={settings.deadband}
        min={0.01}
        max={0.2}
        step={0.01}
        format={(value) => value.toFixed(2)}
        onChange={(value) => updateSettings({ deadband: Math.round(value * 100) / 100 })}
        hint="A smaller imbalance counts as even light."
      />
      <Slider
        label="Animation speed"
        value={settings.animationSpeed}
        min={5}
        max={90}
        step={5}
        format={(value) => `${value}° per second`}
        onChange={(value) => updateSettings({ animationSpeed: value })}
      />
      <button type="button" className="button" disabled={!changed} onClick={() => updateSettings({ sensitivity, deadband, animationSpeed })}>
        Restore defaults
      </button>
    </div>
  );
}
