import type { LightAnalysis } from '../tracking/lightAnalysis';

/**
 * Two power estimates for one virtual reference panel, both from the same light
 * index. Nothing here is an electrical measurement: the prototype has no voltage
 * or current sensor, and an LDR does not measure irradiance.
 *
 *   light index  G = mean calibrated level of the four sensors, limited to 0..1
 *   Panel Power      P = rating * G
 *   Predicted Power  P = rating * G * (1 + coefficient * (cell temperature - 25 °C))
 *                    cell temperature = air temperature + (NOCT - 20 °C) / 0.8 * G
 *
 * More light also heats the cells, and warm cells deliver less. The temperature
 * term and its coefficient are those of Arias and Bae (2021), equation 17,
 * doi.org/10.3390/su132413685. The paper puts the forecast temperature into it;
 * here the usual NOCT rule derives the cell temperature from the light. It is a
 * formula with fixed values, not a trained model.
 *
 * Assumption of the model: index 1 stands for the light of the standard test
 * conditions, under which a panel delivers its rating.
 */
export const RATED_POWER = { default: 400, min: 100, max: 800, step: 10 } as const;

/** In °C and per °C. Air and nominal cell temperature are usual textbook values, the coefficient is the one of the paper. */
export const REFERENCE_PANEL = { airTemperature: 25, nominalCellTemperature: 45, temperatureCoefficient: -0.005 } as const;

const STANDARD_CELL_TEMPERATURE = 25;
/** The nominal cell temperature is defined at 80% of the standard light and 20 °C air. */
const NOMINAL_LIGHT = 0.8;
const NOMINAL_AIR_TEMPERATURE = 20;

export interface PowerEstimate {
  /** Relative light, 0 to 1. */
  light: number;
  /** Panel Power in watts. */
  calculated: number;
  /** Predicted Power in watts. */
  predicted: number;
  /** Panel Power minus Predicted Power: the modelled loss through heat. Not a measured error. */
  difference: number;
}

/** Limited to the range of the model. A reading above the calibrated reference light counts as full light. */
const lightIndex = (level: number): number => Math.min(1, Math.max(0, level));

export const cellTemperature = (light: number): number =>
  REFERENCE_PANEL.airTemperature + ((REFERENCE_PANEL.nominalCellTemperature - NOMINAL_AIR_TEMPERATURE) / NOMINAL_LIGHT) * light;

/** Null when there is no usable light level. */
export function estimatePower(level: number | null, ratedPower: number): PowerEstimate | null {
  if (level === null || !Number.isFinite(level) || !Number.isFinite(ratedPower) || ratedPower < 0) return null;
  const light = lightIndex(level);
  const calculated = ratedPower * light;
  const heat = 1 + REFERENCE_PANEL.temperatureCoefficient * (cellTemperature(light) - STANDARD_CELL_TEMPERATURE);
  const predicted = Math.min(ratedPower, Math.max(0, calculated * heat));
  return { light, calculated, predicted, difference: calculated - predicted };
}

export type PowerState = 'ok' | 'limited' | 'missing' | 'no-data';

/**
 * What the interface may show right now. Pass null for the analysis when the data
 * is not current, so an old estimate never stands there as a live one.
 * `limited`: a sensor is at the end of its range, so the real light may be stronger.
 */
export function currentPower(analysis: LightAnalysis | null, ratedPower: number): { state: PowerState; estimate: PowerEstimate | null } {
  if (!analysis) return { state: 'no-data', estimate: null };
  const estimate = estimatePower(analysis.averages?.all ?? null, ratedPower);
  if (!estimate) return { state: 'missing', estimate: null };
  return { state: analysis.saturated.length > 0 ? 'limited' : 'ok', estimate };
}
