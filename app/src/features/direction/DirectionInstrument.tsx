import { compassPoint, type VirtualPose } from '../../core/tracking/virtualPose';
import { useAppStore } from '../../state/appStore';
import { AnimatedNumber } from '../../ui/AnimatedNumber';
import { formatAngle, formatHeading } from '../../ui/format';
import { GlassCard } from '../../ui/GlassCard';
import { DirectionDial } from './DirectionDial';
import styles from './DirectionInstrument.module.css';

const formatDirection = ({ az, el }: VirtualPose): string => `${compassPoint(az)}, ${formatAngle(el)} high`;

/** Orientation of the virtual farm and direction of the light, as a dial and in numbers. */
export function DirectionInstrument({ className }: { className?: string | undefined }) {
  const estimate = useAppStore((state) => state.light.estimate);
  const sun = useAppStore((state) => state.light.sun);
  const azimuth = useAppStore((state) => Math.round(state.virtualPose.az));
  const elevation = useAppStore((state) => Math.round(state.virtualPose.el));
  const simulated = useAppStore((state) => state.settings.source === 'SIMULATION');
  const balanced = useAppStore((state) => state.telemetry.sample?.analysis.error != null && state.tracking.id !== 'on-hold');

  return (
    <GlassCard title="Direction" aside={<span className={styles.aside}>{simulated ? 'Drag to move the light' : 'Virtual, not geographic'}</span>} className={className}>
      <DirectionDial className={styles.dial} />
      <dl className={styles.values} data-testid="virtual-pose">
        <div>
          <dt>Virtual azimuth</dt>
          <dd>
            <AnimatedNumber value={azimuth} format={formatHeading} />
            <small>{compassPoint(azimuth)}</small>
          </dd>
        </div>
        <div>
          <dt>Virtual elevation</dt>
          <dd>
            <AnimatedNumber value={elevation} format={formatAngle} />
          </dd>
        </div>
      </dl>
      <dl className={styles.lights}>
        {simulated && (
          <div data-sun>
            <dt>Simulated light</dt>
            <dd>{sun ? formatDirection(sun) : 'Not placed'}</dd>
          </div>
        )}
        <div>
          <dt>Estimated light</dt>
          <dd data-testid="light-direction">{estimate ? formatDirection(estimate) : balanced ? 'Even, no direction' : 'Unknown'}</dd>
        </div>
      </dl>
    </GlassCard>
  );
}
