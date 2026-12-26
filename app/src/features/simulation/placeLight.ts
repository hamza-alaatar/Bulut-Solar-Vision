import { FULL_LIMITS, clampPose, type VirtualPose } from '../../core/tracking/virtualPose';
import { hasSun } from '../../simulation/scenarios';
import { useAppStore } from '../../state/appStore';

/**
 * Puts the simulated light somewhere by hand. Scenarios without a movable light
 * give way to one that has it. Does nothing while a real device is selected.
 */
export function placeLight(change: Partial<VirtualPose>): void {
  const { settings, light, updateSettings } = useAppStore.getState();
  if (settings.source !== 'SIMULATION') return;
  const { scenario, sunMode, lightAzimuth, lightElevation } = settings;
  const movable = scenario !== 'day' && hasSun(scenario);
  const chosen = { az: lightAzimuth, el: lightElevation };
  const from = movable && sunMode === 'custom' ? chosen : (light.sun ?? light.estimate ?? chosen);
  const { az, el } = clampPose({ ...from, ...change }, FULL_LIMITS);
  updateSettings({ scenario: movable ? scenario : 'sun', sunMode: 'custom', lightAzimuth: Math.round(az), lightElevation: Math.round(el) });
}
