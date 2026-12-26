import { useImperativeHandle, useRef, type Ref } from 'react';
import { LDR_CHANNELS } from '../core/protocol/schema';
import { compassPoint } from '../core/tracking/virtualPose';
import { useAppStore } from '../state/appStore';
import { NARROW, useMediaQuery } from '../ui/useMediaQuery';
import type { TrackerPlacement } from './farmLayout';
import type { FarmScene } from './FarmScene';
import type { LabelTarget } from './LabelLayer';
import styles from './SceneLabels.module.css';
import { useViewStore } from './viewStore';

export interface SceneLabelsHandle {
  targets: (scene: FarmScene) => LabelTarget[];
}

const STATION_OFFSETS = [[-112, -40], [-112, 40], [-40, -86], [112, 62]] as const;
/** Below the edge of the dial that is nearest to the camera. */
const COMPASS_OFFSETS = [[0, 18], [0, 15]] as const;
const STATION_OFFSETS_TOP = [[0, -72], [0, 84]] as const;
/** Below the array first, so a name never covers the cells. */
const CHIP_OFFSETS = [[0, 14], [0, 26], [0, 0]] as const;
/** The four LDR labels stand outside the sensor head, each on its own side. */
const LDR_SIDE = 104;

function StationNote() {
  const estimate = useAppStore((state) => state.light.estimate);
  return (
    <>
      <strong>Sensor station</strong>
      <span>{estimate ? `Light from ${compassPoint(estimate.az)}` : '4 fixed LDRs, ESP32'}</span>
    </>
  );
}

function LdrLabel({ index }: { index: number }) {
  const value = useAppStore((state) => state.telemetry.sample?.packet.ldr[index] ?? null);
  return (
    <>
      <i style={{ background: `var(--ldr-${index + 1})` }} aria-hidden="true" />
      {LDR_CHANNELS[index]?.id} <strong>{value ?? '—'}</strong>
    </>
  );
}

/** Labels that follow the 3D scene. The render loop moves them, React only fills them. */
export function SceneLabels({ placements, ref }: { placements: readonly TrackerPlacement[]; ref: Ref<SceneLabelsHandle> }) {
  const station = useRef<HTMLDivElement>(null);
  const stationLine = useRef<SVGLineElement>(null);
  const compass = useRef<HTMLParagraphElement>(null);
  const chips = useRef(new Map<string, HTMLElement>());
  const ldrs = useRef<(HTMLElement | null)[]>([]);
  const ldrLines = useRef<(SVGLineElement | null)[]>([]);
  const selected = useViewStore((state) => state.selected);
  const hovered = useViewStore((state) => state.hovered);
  const closeUp = useViewStore((state) => state.active === 'station' || (state.active === 'tour' && state.stop === 'sensors'));
  // A presentation shows the readings and the directions itself, so the picture stays clean.
  const presenting = useViewStore((state) => state.presenting);
  // On a phone or tablet the notes would hide a good part of the farm.
  const small = useMediaQuery(NARROW);
  const quiet = presenting || small;
  const fromAbove = useViewStore((state) => state.active === 'top');
  const all = useAppStore((state) => state.settings.trackerLabels === 'all');
  const named = placements.filter(({ id }) => (all && !presenting) || id === selected || id === hovered);

  useImperativeHandle(ref, () => ({
    targets: (scene) => {
      const list: LabelTarget[] = [];
      ldrs.current.forEach((element, index) => {
        if (!element) return;
        // Seen from the front, the sensor on the farm's right is on the left of the screen.
        const side = scene.station.ldrSide(index);
        list.push({ element, line: ldrLines.current[index] ?? null, anchor: (target) => scene.station.ldrPosition(index, target), offsets: [[side[0] * LDR_SIDE, side[1] * 26]] });
      });
      if (station.current) list.push({ element: station.current, line: stationLine.current, anchor: (target) => target.copy(scene.anchors.sensorHead), offsets: fromAbove ? STATION_OFFSETS_TOP : STATION_OFFSETS });
      if (compass.current) list.push({ element: compass.current, anchor: (target) => target.copy(scene.anchors.compass), offsets: COMPASS_OFFSETS });
      // The selected and hovered names win over their neighbours.
      const ordered = placements.toSorted((a, b) => Number(b.id === selected || b.id === hovered) - Number(a.id === selected || a.id === hovered));
      for (const { id } of ordered) {
        const element = chips.current.get(id);
        const index = placements.findIndex((placement) => placement.id === id);
        if (element) list.push({ element, anchor: (target) => scene.farm.labelAnchor(index, target), offsets: CHIP_OFFSETS, hidden: (anchor, camera) => scene.farm.hides(anchor, camera, id) });
      }
      return list;
    },
  }));

  return (
    <div className={styles.layer} data-testid="scene-labels">
      <svg aria-hidden="true">
        {closeUp ? (
          LDR_CHANNELS.map(({ id }, i) => (
            <line
              key={id}
              ref={(element) => {
                ldrLines.current[i] = element;
              }}
            />
          ))
        ) : (
          !quiet && <line ref={stationLine} />
        )}
      </svg>
      {closeUp ? (
        LDR_CHANNELS.map(({ id }, i) => (
          <p
            key={id}
            className={styles.ldr}
            ref={(element) => {
              ldrs.current[i] = element;
            }}
          >
            <LdrLabel index={i} />
          </p>
        ))
      ) : (
        !quiet && (
          <div ref={station} className={styles.card}>
            <StationNote />
          </div>
        )
      )}
      {!quiet && (
        <p ref={compass} className={styles.note}>
          Virtual compass
        </p>
      )}
      {named.map(({ id }) => (
        <span
          key={id}
          className={styles.chip}
          data-selected={id === selected}
          ref={(element) => {
            if (element) chips.current.set(id, element);
            else chips.current.delete(id);
          }}
        >
          {id}
        </span>
      ))}
    </div>
  );
}
