import type { BufferGeometry } from 'three';
import { GeometryBuilder } from './GeometryBuilder';

/** Centre of the sensor head above the ground, and the distance of each LDR from it. */
export const SENSOR_HEAD = { height: 1.22, spread: 0.082 } as const;

/** Housing with a cross-shaped shade, so that every sensor sees a different part of the sky. Origin: its centre. */
export function sensorHeadGeometry(): BufferGeometry {
  const { spread } = SENSOR_HEAD;
  const front = -0.02;
  const builder = new GeometryBuilder()
    .box([0.36, 0.36, 0.034], [0, 0, 0], { bevel: 0.01 })
    .box([0.36, 0.011, 0.13], [0, 0, front - 0.06], { bevel: 0.002 })
    .box([0.011, 0.36, 0.13], [0, 0, front - 0.06], { bevel: 0.002 })
    .box([0.11, 0.11, 0.05], [0, 0, 0.034], { bevel: 0.006 });
  for (const x of [-spread, spread]) for (const y of [-spread, spread]) builder.cylinder(0.047, 0.022, [x, y, front - 0.008], 'z', { segments: 30 });
  return builder.build();
}

export function stationBaseGeometry(): BufferGeometry {
  return new GeometryBuilder().box([0.62, 0.1, 0.62], [0, 0.05, 0], { bevel: 0.02 }).build();
}

/** Post with base plate, anchor bolts and the fixed head bracket. */
export function stationPostGeometry(): BufferGeometry {
  const top = SENSOR_HEAD.height - 0.06;
  const builder = new GeometryBuilder()
    .box([0.24, 0.016, 0.24], [0, 0.108, 0], { bevel: 0.003 })
    .cylinder(0.034, top - 0.1, [0, 0.1 + (top - 0.1) / 2, 0.05], 'y', { segments: 28 })
    .ring(0.036, 0.005, [0, 0.118, 0.05])
    .box([0.08, 0.05, 0.1], [0, top, 0.045], { bevel: 0.006 });
  for (const x of [-0.09, 0.09]) for (const z of [-0.09, 0.09]) builder.bolt([x, 0.116, z], 'y', 1, 0.011);
  // Clamps of the controller box.
  for (const y of [CONTROLLER_BOX.y - 0.06, CONTROLLER_BOX.y + 0.06]) builder.box([0.09, 0.018, 0.09], [0.012, y, 0.05], { bevel: 0.004 });
  return builder.build();
}

/** Sensor cable from the head to the controller, and the supply cable to the ground. */
export function stationCableGeometry(): BufferGeometry {
  const { x, y } = CONTROLLER_BOX;
  return new GeometryBuilder()
    .tube([[0.03, SENSOR_HEAD.height - 0.05, 0.05], [0.075, 1.06, 0.075], [0.062, 0.94, 0.07], [x - 0.02, y + 0.1, 0.05]], 0.008, 36)
    .tube([[x, y - 0.12, 0.05], [x - 0.005, 0.45, 0.06], [0.07, 0.2, 0.09], [0.12, 0.12, 0.2], [0.3, 0.03, 0.34]], 0.009, 44)
    .build();
}

/** Outer size of the controller cabinet in metres. */
export const CABINET = { width: 2.3, height: 1.42, depth: 0.95, base: 0.16 } as const;

export function cabinetBodyGeometry(): BufferGeometry {
  const { width, height, depth, base } = CABINET;
  const middle = base + height / 2;
  const front = -depth / 2;
  const builder = new GeometryBuilder()
    .box([width, height, depth], [0, middle, 0], { bevel: 0.018 })
    .box([width + 0.09, 0.05, depth + 0.12], [0, base + height + 0.02, -0.01], { bevel: 0.012 })
    // Raised door leaves leave narrow, dark seams between them.
    .box([width * 0.455, height * 0.86, 0.022], [width * 0.236, middle, front - 0.012], { bevel: 0.007 })
    .box([width * 0.455, height * 0.86, 0.022], [-width * 0.236, middle, front - 0.012], { bevel: 0.007 })
    .box([0.02, height * 0.8, depth * 0.76], [width / 2 + 0.008, middle, 0], { bevel: 0.006 })
    .box([0.02, height * 0.8, depth * 0.76], [-width / 2 - 0.008, middle, 0], { bevel: 0.006 });
  return builder.build();
}

export function cabinetSteelGeometry(): BufferGeometry {
  const { width, height, depth, base } = CABINET;
  const front = -depth / 2 - 0.023;
  const middle = base + height / 2;
  const builder = new GeometryBuilder()
    .box([0.026, 0.2, 0.024], [-0.05, middle - 0.3, front - 0.02], { bevel: 0.006 })
    .box([0.045, 0.27, 0.01], [-0.05, middle - 0.3, front - 0.004], { bevel: 0.004 });
  for (const side of [-1, 1] as const) {
    for (const dy of [-0.44, 0, 0.44]) builder.cylinder(0.013, 0.11, [side * (width / 2 - 0.045), middle + dy, front - 0.004], 'y', { segments: 16 });
    builder.ring(0.035, 0.008, [side * (width / 2 - 0.2), base + height + 0.08, 0], 'x');
  }
  return builder.build();
}

/** Plinth, louvres and the display bezel. */
export function cabinetDarkGeometry(): BufferGeometry {
  const { width, height, depth, base } = CABINET;
  const front = -depth / 2 - 0.023;
  const builder = new GeometryBuilder()
    .box([width - 0.08, base, depth - 0.08], [0, base / 2, 0], { bevel: 0.01 })
    .box([1.3, 0.44, 0.016], [0.36, base + height * 0.72, front - 0.004], { bevel: 0.012 });
  for (let i = 0; i < 9; i += 1) {
    builder.box([0.7, 0.013, 0.02], [0.6, base + 0.24 + i * 0.036, front - 0.004], { turn: [0.5, 0, 0], bevel: 0 });
    builder.box([0.013, 0.013, 0.5], [width / 2 + 0.02, base + 0.36 + i * 0.05, 0], { bevel: 0 });
  }
  return builder.build();
}

/** Transparent-lid enclosure on the station post, with a development board inside. */
export const CONTROLLER_BOX = { x: 0.105, y: 0.68, z: 0.05, width: 0.24, height: 0.19 } as const;

export function controllerBoxGeometry(): BufferGeometry {
  const { x, y, z, width, height } = CONTROLLER_BOX;
  return new GeometryBuilder()
    .box([0.05, height, width], [x - 0.03, y, z], { bevel: 0.008 })
    .box([0.044, 0.01, width], [x + 0.012, y + height / 2 - 0.005, z], { bevel: 0.002 })
    .box([0.044, 0.01, width], [x + 0.012, y - height / 2 + 0.005, z], { bevel: 0.002 })
    .box([0.044, height, 0.01], [x + 0.012, y, z + width / 2 - 0.005], { bevel: 0.002 })
    .box([0.044, height, 0.01], [x + 0.012, y, z - width / 2 + 0.005], { bevel: 0.002 })
    .cylinder(0.014, 0.03, [x, y - height / 2 - 0.012, z + 0.05], 'y', { segments: 14 })
    .cylinder(0.014, 0.03, [x, y - height / 2 - 0.012, z - 0.05], 'y', { segments: 14 })
    .build();
}
