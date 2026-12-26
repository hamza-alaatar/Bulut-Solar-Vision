import { PlaneGeometry, type BufferGeometry } from 'three';
import { MODULE } from '../farmLayout';
import { GeometryBuilder, type Point } from './GeometryBuilder';

const FRONT = -MODULE.depth / 2;
const BACK = MODULE.depth / 2;
/** Width of the frame lip that covers the glass edge. */
export const FRAME_LIP = 0.011;
const GLASS_Z = FRONT + 0.0014;
const BACKSHEET_Z = FRONT + 0.0065;

/**
 * Cross-section of the aluminium frame: distance from the outer edge, then
 * depth. Listed around the profile so that every edge faces outwards.
 */
const FRAME_PROFILE: readonly (readonly [inset: number, z: number])[] = [
  [FRAME_LIP, GLASS_Z],
  [FRAME_LIP, FRONT + 0.0006],
  [FRAME_LIP - 0.0006, FRONT],
  [0.0016, FRONT],
  [0, FRONT + 0.0016],
  [0, BACK - 0.0016],
  [0.0016, BACK],
  [0.028, BACK],
  [0.028, BACK - 0.002],
  [0.002, BACK - 0.002],
  [0.002, BACKSHEET_Z],
];

/** The profile swept around the module with mitred corners. */
export function frameGeometry(): BufferGeometry {
  const builder = new GeometryBuilder();
  const corner = (side: number, end: 0 | 1, inset: number, z: number): Point => {
    const x = MODULE.width / 2 - inset;
    const y = MODULE.height / 2 - inset;
    const corners: readonly [number, number][] = [[-x, -y], [x, -y], [x, y], [-x, y]];
    const [cx, cy] = corners[(side + end) % 4] as [number, number];
    return [cx, cy, z];
  };
  for (let side = 0; side < 4; side += 1) {
    for (let i = 0; i + 1 < FRAME_PROFILE.length; i += 1) {
      const [insetA, zA] = FRAME_PROFILE[i] as readonly [number, number];
      const [insetB, zB] = FRAME_PROFILE[i + 1] as readonly [number, number];
      builder.quad([corner(side, 0, insetA, zA), corner(side, 1, insetA, zA), corner(side, 1, insetB, zB), corner(side, 0, insetB, zB)]);
    }
  }
  return builder.build();
}

/** Glass over the cells. The cells themselves are drawn by the material, sharp at any distance. */
export function glassGeometry(): BufferGeometry {
  return new PlaneGeometry(MODULE.width - 2 * FRAME_LIP, MODULE.height - 2 * FRAME_LIP).rotateY(Math.PI).translate(0, 0, GLASS_Z);
}

export function backsheetGeometry(): BufferGeometry {
  return new PlaneGeometry(MODULE.width - 0.004, MODULE.height - 0.004).translate(0, 0, BACKSHEET_Z);
}

/** Junction box, both leads and their connectors on the rear side. */
export function moduleWiringGeometry(): BufferGeometry {
  const top = MODULE.height / 2 - 0.2;
  const z = BACKSHEET_Z + 0.011;
  const builder = new GeometryBuilder()
    .box([0.115, 0.095, 0.022], [0, top, z], { bevel: 0.005 })
    .box([0.095, 0.075, 0.005], [0, top, z + 0.012], { bevel: 0.002 });
  for (const side of [-1, 1] as const) {
    builder
      .cylinder(0.007, 0.02, [side * 0.04, top - 0.055, z], 'y', { segments: 12 })
      .tube([[side * 0.04, top - 0.06, z], [side * 0.05, top - 0.2, z + 0.004], [side * 0.16, top - 0.34, z + 0.012], [side * 0.3, top - 0.38, z + 0.012]], 0.0032)
      .cylinder(0.0085, 0.05, [side * 0.325, top - 0.383, z + 0.012], 'x', { segments: 12 })
      .cylinder(0.0065, 0.035, [side * 0.365, top - 0.383, z + 0.012], 'x', { segments: 12 });
  }
  return builder.build();
}

/** White type label with a barcode-like block, as found on every real module. */
export function moduleLabelGeometry(): BufferGeometry {
  return new PlaneGeometry(0.16, 0.1).translate(-0.27, MODULE.height / 2 - 0.2, BACKSHEET_Z + 0.0006);
}
