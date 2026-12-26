import { useRef, type PointerEvent } from 'react';
import type { VirtualPose } from '../../core/tracking/virtualPose';
import { sceneCamera } from '../../scene/viewStore';
import { motionConfig, virtualFarm } from '../../scene/virtualFarm';
import { useAppStore } from '../../state/appStore';
import { prefersReducedMotion, useFrameLoop } from '../../ui/motion';
import { placeLight } from '../simulation/placeLight';
import styles from './DirectionDial.module.css';

/** Azimuth of each letter. The sensors look to virtual south, see `headingOf`. */
const POINTS = [
  ['S', 0],
  ['W', 90],
  ['N', 180],
  ['E', 270],
] as const;
const RADIUS = 72;
const GAUGE = 74;
const COMPASS_CENTRE = { x: 84, y: 84 };
const GAUGE_CENTRE = { x: 182, y: 132 };

const turn = (degrees: number): string => `rotate(${degrees.toFixed(2)})`;
const polar = (degrees: number, radius: number): string => {
  const angle = (degrees * Math.PI) / 180;
  return `${(Math.sin(angle) * radius).toFixed(2)} ${(-Math.cos(angle) * radius).toFixed(2)}`;
};

/** Arc between two bearings, clockwise. */
function arc(from: number, to: number, radius: number): string {
  if (to - from >= 360) return `M0 ${-radius}A${radius} ${radius} 0 1 1 0 ${radius}A${radius} ${radius} 0 1 1 0 ${-radius}`;
  return `M${polar(from, radius)}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${polar(to, radius)}`;
}

/** -180 to 180 degrees. */
const wrap = (degrees: number): number => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** Moves an angle towards a goal on the short way around. */
const glide = (from: number, to: number, share: number): number => from + wrap(to - from) * share;

/** Bearing on the screen of the top of the dial. The camera looks away from the side it stands on. */
const topOfDial = (): number => sceneCamera.azimuth + 180;

type Drag = PointerEvent<SVGGraphicsElement>;

/** Position of the pointer in the units of the drawing. */
function pointerFrom({ currentTarget, clientX, clientY }: Drag, centre: { x: number; y: number }): { x: number; y: number } {
  const matrix = currentTarget.ownerSVGElement?.getScreenCTM();
  if (!matrix) return { x: 0, y: 0 };
  const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  return { x: point.x - centre.x, y: point.y - centre.y };
}

function turnLight(event: Drag): void {
  const { x, y } = pointerFrom(event, COMPASS_CENTRE);
  placeLight({ az: wrap((Math.atan2(x, -y) * 180) / Math.PI + topOfDial()) });
}

function raiseLight(event: Drag): void {
  const { x, y } = pointerFrom(event, GAUGE_CENTRE);
  placeLight({ el: (Math.atan2(-y, Math.max(0, x)) * 180) / Math.PI });
}

const draggable = (move: (event: Drag) => void) => ({
  className: styles.handle,
  onPointerDown: (event: Drag) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    move(event);
  },
  onPointerMove: (event: Drag) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event);
  },
});
const TURN_LIGHT = draggable(turnLight);
const RAISE_LIGHT = draggable(raiseLight);

/**
 * Compass and elevation gauge of the virtual farm. The compass turns with the
 * camera, so a direction on it points the same way as in the 3D view. With a
 * simulated light, both parts can be dragged to move that light.
 */
export function DirectionDial({ className }: { className?: string | undefined }) {
  const estimate = useAppStore((state) => state.light.estimate);
  const sun = useAppStore((state) => state.light.sun);
  const settings = useAppStore((state) => state.settings);
  const { limits } = motionConfig(settings);
  const movable = settings.source === 'SIMULATION';

  const rose = useRef<SVGGElement>(null);
  const panel = useRef<SVGGElement>(null);
  const light = useRef<SVGGElement>(null);
  const tilt = useRef<SVGGElement>(null);
  const lightTilt = useRef<SVGGElement>(null);
  const letters = useRef<(SVGTextElement | null)[]>([]);
  const shown = useRef<VirtualPose | null>(null);
  const known = sun ?? estimate;

  useFrameLoop((delta) => {
    const up = topOfDial();
    rose.current?.setAttribute('transform', turn(-up));
    letters.current.forEach((letter, i) => {
      const bearing = POINTS[i]?.[1] ?? 0;
      letter?.setAttribute('transform', `translate(${polar(bearing, 53)}) rotate(${up.toFixed(2)})`);
    });
    const { az, el } = virtualFarm.shown;
    panel.current?.setAttribute('transform', turn(az));
    tilt.current?.setAttribute('transform', turn(-el));
    if (known) {
      const share = shown.current && !prefersReducedMotion() ? 1 - Math.exp(-(sun ? 18 : 8) * delta) : 1;
      const from = shown.current ?? known;
      shown.current = { az: glide(from.az, known.az, share), el: from.el + (known.el - from.el) * share };
      light.current?.setAttribute('transform', turn(shown.current.az));
      lightTilt.current?.setAttribute('transform', turn(-shown.current.el));
    } else {
      shown.current = null;
    }
  });

  return (
    <svg className={`${styles.dial} ${className ?? ''}`} viewBox="0 0 270 168" role="img" aria-label="Virtual compass and elevation of the farm and the light">
      <g transform={`translate(${COMPASS_CENTRE.x} ${COMPASS_CENTRE.y})`}>
        <circle r={RADIUS + 8} className={styles.face} />
        <g ref={rose}>
          {Array.from({ length: 24 }, (_, i) => (
            <line key={i} y1={-RADIUS - 4} y2={-RADIUS + (i % 6 === 0 ? 5 : 0)} transform={turn(i * 15)} className={styles.tick} data-main={i % 6 === 0} />
          ))}
          <path d={arc(limits.az[0], limits.az[1], RADIUS + 8)} className={styles.range} />
          {POINTS.map(([name], i) => (
            <text
              key={name}
              ref={(element) => {
                letters.current[i] = element;
              }}
              className={styles.letter}
              data-north={name === 'N'}
            >
              {name}
            </text>
          ))}
          <g ref={light} className={styles.light} data-known={known !== null}>
            <path d={`M0 0L${polar(-11, RADIUS - 2)}A${RADIUS - 2} ${RADIUS - 2} 0 0 1 ${polar(11, RADIUS - 2)}Z`} />
            <circle cy={-RADIUS - 1} r={sun ? 6 : 4.5} data-sun={sun !== null} />
          </g>
          <g ref={panel} className={styles.panel}>
            <rect x={-19} y={-3} width={38} height={6} rx={1.5} />
            <path d="M0 -8V-32M-5.500 -26.500L0 -33L5.500 -26.500" />
          </g>
        </g>
        {movable && <circle r={RADIUS + 11} data-testid="light-compass" {...TURN_LIGHT} />}
      </g>
      <g transform={`translate(${GAUGE_CENTRE.x} ${GAUGE_CENTRE.y})`}>
        <path d={`M${GAUGE} 0A${GAUGE} ${GAUGE} 0 0 0 0 ${-GAUGE}`} className={styles.gauge} />
        {[0, 30, 60, 90].map((degrees) => (
          <line key={degrees} x1={GAUGE - 4} x2={GAUGE} transform={turn(-degrees)} className={styles.tick} data-main />
        ))}
        <line x1={0} x2={GAUGE} className={styles.horizon} />
        <g ref={lightTilt} className={styles.light} data-known={known !== null}>
          <line x1={14} x2={GAUGE - 8} />
          <circle cx={GAUGE} r={sun ? 6 : 4.5} data-sun={sun !== null} />
        </g>
        <g ref={tilt} className={styles.panel}>
          <rect x={-3} y={-19} width={6} height={38} rx={1.5} />
          <path d="M8 0H32M26.500 -5.500L33 0L26.500 5.500" />
        </g>
        <text x={GAUGE / 2 + 4} y={24} className={styles.caption}>
          Elevation
        </text>
        {movable && <path d={`M0 8H${GAUGE + 12}V0A${GAUGE + 12} ${GAUGE + 12} 0 0 0 0 ${-GAUGE - 12}Z`} data-testid="light-gauge" {...RAISE_LIGHT} />}
      </g>
    </svg>
  );
}
