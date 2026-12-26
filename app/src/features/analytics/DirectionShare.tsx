import { useAppStore } from '../../state/appStore';
import { formatPercent } from '../../ui/format';
import { GlassCard } from '../../ui/GlassCard';
import { ANALYTICS_WINDOW_OPTIONS } from '../../ui/historyWindows';
import styles from './DirectionShare.module.css';
import { useRecorder } from './useRecorder';

const RADIUS = 58;

/** Wedge of a circle around one of the eight compass points. The area, not the radius, shows the share. */
function wedge(index: number, size: number): string {
  const radius = RADIUS * Math.sqrt(size);
  const corner = (degrees: number) => {
    const angle = (degrees * Math.PI) / 180;
    return `${(Math.sin(angle) * radius).toFixed(2)} ${(-Math.cos(angle) * radius).toFixed(2)}`;
  };
  return `M0 0L${corner(index * 45 - 20)}A${radius.toFixed(2)} ${radius.toFixed(2)} 0 0 1 ${corner(index * 45 + 20)}Z`;
}

/** Where the light came from during the chosen time. */
export function DirectionShare() {
  const windowSeconds = useAppStore((state) => state.settings.analyticsWindow);
  const directions = useRecorder((recorder) => recorder.directions(performance.now() - windowSeconds * 1000));
  const largest = Math.max(...directions.map(({ share }) => share));
  const ranked = directions.filter(({ share }) => share >= 0.005).toSorted((a, b) => b.share - a.share).slice(0, 5);
  return (
    <GlassCard title="Light direction" aside={<span className={styles.aside}>Last {ANALYTICS_WINDOW_OPTIONS.find(({ id }) => id === windowSeconds)?.label}</span>}>
      <div className={styles.body}>
        <svg viewBox="-76 -76 152 152" role="img" aria-label="Share of the time per virtual light direction">
          {[0.25, 0.5625, 1].map((size) => (
            <circle key={size} r={RADIUS * Math.sqrt(size)} />
          ))}
          {largest > 0 && directions.map(({ point, share }, i) => share > 0 && <path key={point} d={wedge(i, share / largest)}><title>{`${point}: ${formatPercent(share)}`}</title></path>)}
          <text y={-67}>N</text>
          <text x={67}>E</text>
          <text y={67}>S</text>
          <text x={-67}>W</text>
        </svg>
        {ranked.length === 0 ? (
          <p>No direction found in this time.</p>
        ) : (
          <ol>
            {ranked.map(({ point, share }) => (
              <li key={point}>
                <span>{point}</span>
                <i style={{ width: `${(share / largest) * 100}%` }} aria-hidden="true" />
                <strong>{formatPercent(share)}</strong>
              </li>
            ))}
          </ol>
        )}
      </div>
    </GlassCard>
  );
}
