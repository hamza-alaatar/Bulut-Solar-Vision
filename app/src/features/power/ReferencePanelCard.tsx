import { RATED_POWER } from '../../core/power/powerModel';
import { useAppStore } from '../../state/appStore';
import { Slider } from '../../ui/controls';
import { GlassCard } from '../../ui/GlassCard';
import styles from './ReferencePanelCard.module.css';

/** The one free parameter of the power model. */
export function ReferencePanelCard() {
  const ratedPower = useAppStore((state) => state.settings.ratedPower);
  const updateSettings = useAppStore((state) => state.updateSettings);
  return (
    <GlassCard title="Reference panel">
      <Slider
        label="Rated power"
        value={ratedPower}
        min={RATED_POWER.min}
        max={RATED_POWER.max}
        step={RATED_POWER.step}
        format={(value) => `${value} W`}
        onChange={(value) => updateSettings({ ratedPower: value })}
        hint="A model value for both estimates. The prototype does not measure electricity."
      />
      <dl className={styles.formulas}>
        <div data-power="panel">
          <dt>Panel Power</dt>
          <dd>rated power × relative light</dd>
        </div>
        <div data-power="predicted">
          <dt>Predicted Power</dt>
          <dd>the same, less the loss of a warm panel: 0.5% per °C above 25 °C</dd>
        </div>
      </dl>
    </GlassCard>
  );
}
