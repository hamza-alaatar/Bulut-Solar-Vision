import { isLowPowerRenderer } from './webgl';

export const QUALITY_SETTINGS = [
  { id: 'auto', label: 'Automatic' },
  { id: 'ultra', label: 'Ultra' },
  { id: 'high', label: 'High' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'light', label: 'Light' },
] as const;

export type QualitySetting = (typeof QUALITY_SETTINGS)[number]['id'];
export type QualityLevel = Exclude<QualitySetting, 'auto'>;

export interface QualityProfile {
  /** Rendered pixels per CSS pixel: at least `min`, at most `max`, otherwise the value of the display. */
  pixelRatio: { min: number; max: number };
  /** Samples per pixel for edge smoothing. */
  samples: number;
  shadowMapSize: number;
  /** Resolution of the ambient occlusion relative to the picture. 0 turns it off. */
  ambientOcclusion: number;
  bloom: boolean;
  /** While something moves, the shadows are drawn again every so many frames. */
  shadowInterval: number;
  /** Resolutions to fall back to, one after the other, when the device cannot keep up. */
  scales: readonly number[];
  /** Draws every second frame while neither the camera nor the panels move. Saves the battery of a phone. */
  restful: boolean;
}

const SCALES = [1, 0.85, 0.7] as const;

export const QUALITY: Record<QualityLevel, QualityProfile> = {
  ultra: { pixelRatio: { min: 1.5, max: 2 }, samples: 4, shadowMapSize: 4096, ambientOcclusion: 0.75, bloom: true, shadowInterval: 1, scales: SCALES, restful: false },
  high: { pixelRatio: { min: 1, max: 1.5 }, samples: 4, shadowMapSize: 4096, ambientOcclusion: 1, bloom: true, shadowInterval: 1, scales: SCALES, restful: false },
  balanced: { pixelRatio: { min: 1, max: 1 }, samples: 2, shadowMapSize: 2048, ambientOcclusion: 0, bloom: false, shadowInterval: 1, scales: SCALES, restful: false },
  // Phones have small but very dense screens, so the picture needs more pixels per CSS pixel than on a desktop.
  light: { pixelRatio: { min: 1, max: 2 }, samples: 2, shadowMapSize: 1024, ambientOcclusion: 0, bloom: false, shadowInterval: 3, scales: [...SCALES, 0.5], restful: true },
};

/** What Automatic falls back to when the lowest resolution of a level is still too slow. */
const LEVELS = ['high', 'balanced', 'light'] as const;

/**
 * Automatic starts phones and tablets on Light, integrated and software graphics
 * on Balanced. `eased` counts the levels it had to give up since the page opened.
 */
export function resolveQuality(setting: QualitySetting, renderer: string | null, touch = false, eased = 0): QualityLevel {
  if (setting !== 'auto') return setting;
  const start = touch ? 2 : renderer === null || isLowPowerRenderer(renderer) ? 1 : 0;
  return LEVELS[Math.min(LEVELS.length - 1, start + eased)] ?? 'light';
}

export const basePixelRatio = ({ pixelRatio }: QualityProfile, display: number): number => Math.min(pixelRatio.max, Math.max(pixelRatio.min, display));

/** Slower than about 48 frames per second. */
const SLOW_FRAME_MS = 21;
const SLOW_SECONDS = 3;
/** A level is only given up after a longer time, because that changes how the picture looks. */
const HOPELESS_SECONDS = 6;
/** Below 8 frames per second the page itself no longer reacts well, so the small steps are skipped. */
const CRAWLING_FRAME_MS = 125;
/** Browsers draw covered windows about once per second. That says nothing about the graphics card. */
const THROTTLED_FRAME_MS = 900;

/**
 * Lowers the resolution in small steps when the graphics card cannot keep
 * up for several seconds, or at once when it is far too slow. It never raises it again by itself, because switching
 * back and forth would be more disturbing than a slightly softer picture.
 */
export class AdaptiveResolution {
  private step = 0;
  private slowFor = 0;
  /** True while the picture is far too slow, not just a little. */
  crawling = false;
  private scales: readonly number[] = SCALES;

  get scale(): number {
    return this.scales[this.step] ?? 1;
  }

  /** True when even the lowest resolution stays too slow. */
  get hopeless(): boolean {
    return this.step === this.scales.length - 1 && this.slowFor >= (this.crawling ? SLOW_SECONDS : HOPELESS_SECONDS);
  }

  reset(scales: readonly number[] = SCALES): void {
    this.scales = scales;
    this.step = 0;
    this.slowFor = 0;
  }

  /** @returns true when the scale changed. */
  observe(averageFrameMs: number, overSeconds: number): boolean {
    this.slowFor = averageFrameMs > SLOW_FRAME_MS && averageFrameMs < THROTTLED_FRAME_MS ? this.slowFor + overSeconds : 0;
    this.crawling = this.slowFor > 0 && averageFrameMs > CRAWLING_FRAME_MS;
    if (this.slowFor < SLOW_SECONDS || this.step >= this.scales.length - 1) return false;
    this.step = this.crawling ? this.scales.length - 1 : this.step + 1;
    this.slowFor = 0;
    return true;
  }
}
