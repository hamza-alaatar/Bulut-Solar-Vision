import { useAppStore } from '../state/appStore';
import { TOUCH, useMediaQuery } from '../ui/useMediaQuery';
import { resolveQuality, type QualityLevel } from './quality';

/** The level in use: the choice of the user, or what this device can draw smoothly. */
export function useQualityLevel(): QualityLevel {
  const touch = useMediaQuery(TOUCH);
  return useAppStore(({ settings, graphics }) => resolveQuality(settings.quality, graphics.renderer, touch, graphics.eased));
}
