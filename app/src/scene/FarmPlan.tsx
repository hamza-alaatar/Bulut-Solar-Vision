import { useMemo, useRef } from 'react';
import { useAppStore } from '../state/appStore';
import { useFrameLoop } from '../ui/motion';
import { MODULE, arraySize, trackerPlacements, type FarmLayout } from './farmLayout';
import styles from './FarmPlan.module.css';
import { createSitePlan } from './sitePlan';
import { virtualFarm } from './virtualFarm';

const RAD = Math.PI / 180;

/**
 * The farm from above as a drawing, for browsers without WebGL. It reads the same
 * shared orientation as the 3D view, so all arrays still turn together. Virtual
 * north is at the top: +Z in the scene is up here, and -X is right.
 */
export function FarmPlan({ layout }: { layout: FarmLayout }) {
  const site = useMemo(() => createSitePlan(layout), [layout]);
  const { width, height } = arraySize(layout.modulesPerTracker);
  const known = useAppStore((state) => state.light.sun ?? state.light.estimate);
  const simulated = useAppStore((state) => state.light.sun !== null);
  const arrays = useRef<(SVGGElement | null)[]>([]);

  useFrameLoop(() => {
    const { az, el } = virtualFarm.shown;
    // A flat array shows its full height from above, an upright one only its edge.
    const depth = Math.max(0.12, Math.sin(el * RAD));
    for (const array of arrays.current) array?.setAttribute('transform', `rotate(${az.toFixed(2)}) scale(1 ${depth.toFixed(3)})`);
  });

  const margin = 1.9;
  const [halfWidth, halfDepth] = [site.halfWidth + margin, site.halfDepth + margin];
  const [sunX, sunY] = known ? [-Math.sin(known.az * RAD) * (halfWidth - 0.75), Math.cos(known.az * RAD) * (halfDepth - 0.75)] : [0, 0];
  return (
    <svg className={styles.plan} viewBox={`${-halfWidth} ${-halfDepth} ${halfWidth * 2} ${halfDepth * 2}`} role="img" aria-label="The virtual solar farm from above">
      <rect x={-site.halfWidth} y={-site.halfDepth} width={site.halfWidth * 2} height={site.halfDepth * 2} rx={0.3} className={styles.ground} />
      <text y={-site.halfDepth - 0.7}>N</text>
      <text y={site.halfDepth + 0.8}>S</text>
      <text x={site.halfWidth + 0.8}>E</text>
      <text x={-site.halfWidth - 0.8}>W</text>
      {trackerPlacements(layout).map(({ id, x, z }, i) => (
        <g key={id} transform={`translate(${-x} ${-z})`}>
          <g
            ref={(element) => {
              arrays.current[i] = element;
            }}
          >
            {Array.from({ length: layout.modulesPerTracker }, (_, module) => (
              <rect key={module} x={-width / 2 + module * (MODULE.width + MODULE.gap)} y={-height / 2} width={MODULE.width} height={height} rx={0.04} className={styles.module} />
            ))}
            <path d={`M${-width / 2} ${height / 2}H${width / 2}`} className={styles.front} />
          </g>
        </g>
      ))}
      {known && (
        <g className={styles.light} data-sun={simulated}>
          <line x1={sunX} y1={sunY} x2={sunX * 0.72} y2={sunY * 0.72} />
          <circle cx={sunX} cy={sunY} r={0.42} />
        </g>
      )}
    </svg>
  );
}
