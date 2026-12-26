import type { BufferGeometry } from 'three';
import { MODULE, arraySize } from '../farmLayout';
import { ACTUATOR, COLUMN_TOP, FOUNDATION_TOP, PIVOT_HEIGHT } from '../trackerRig';
import { GeometryBuilder } from './GeometryBuilder';

const COLUMN_RADIUS = 0.084;
const QUARTERS = [0, 1, 2, 3].map((i) => (i * Math.PI) / 2);
const TUBE = 0.1;
const RAIL = { width: 0.042, depth: 0.056 };
/** Rails lie between the torque tube and the rear side of the modules. */
const RAIL_Z = -TUBE / 2 - RAIL.depth / 2;
const MODULE_FRONT_Z = -0.1275 - MODULE.depth / 2;

/** Pier cap in the ground. Origin: ground level. */
export function foundationGeometry(): BufferGeometry {
  return new GeometryBuilder()
    .box([0.96, 0.08, 0.96], [0, 0.03, 0], { bevel: 0.018 })
    .box([0.74, FOUNDATION_TOP - 0.06, 0.74], [0, (FOUNDATION_TOP + 0.06) / 2, 0], { bevel: 0.024 })
    .build();
}

/** Base plate, column and anchor bolts. Origin: ground level. Never moves. */
export function columnGeometry(): BufferGeometry {
  const builder = new GeometryBuilder()
    .box([0.4, 0.024, 0.4], [0, FOUNDATION_TOP + 0.012, 0])
    .cylinder(COLUMN_RADIUS, COLUMN_TOP - FOUNDATION_TOP - 0.024, [0, (COLUMN_TOP + FOUNDATION_TOP + 0.024) / 2, 0], 'y', { segments: 40 })
    .ring(COLUMN_RADIUS + 0.002, 0.007, [0, FOUNDATION_TOP + 0.026, 0])
    .cylinder(0.142, 0.022, [0, COLUMN_TOP - 0.034, 0], 'y', { segments: 40 });
  for (const angle of QUARTERS) {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    // Triangular stiffeners between plate and column, drawn as leaning plates.
    builder.box([0.095, 0.15, 0.01], [cos * 0.108, FOUNDATION_TOP + 0.09, sin * 0.108], { turn: [0, -angle, 0], bevel: 0.002 });
    const [x, z] = [(cos - sin) * 0.155, (sin + cos) * 0.155];
    builder.bolt([x, FOUNDATION_TOP + 0.024, z], 'y', 1, 0.017).cylinder(0.009, 0.06, [x, FOUNDATION_TOP + 0.05, z], 'y', { segments: 10 });
  }
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
    builder.bolt([Math.cos(angle) * 0.117, COLUMN_TOP - 0.045, Math.sin(angle) * 0.117], 'y', -1, 0.009);
  }
  return builder.build();
}

/** Cable conduit on the column and the terminal box. Origin: ground level. */
export function columnCableGeometry(): BufferGeometry {
  return new GeometryBuilder()
    .tube([[-0.3, 0.03, 0.22], [-0.24, 0.235, 0.17], [-0.12, 0.27, 0.07], [-0.105, 0.42, 0.02], [-0.103, 0.8, 0.02], [-0.103, COLUMN_TOP - 0.06, 0.02]], 0.0125, 44)
    .box([0.022, 0.018, 0.034], [-0.098, 0.5, 0.02], { bevel: 0.003 })
    .box([0.022, 0.018, 0.034], [-0.098, 0.95, 0.02], { bevel: 0.003 })
    .box([0.07, 0.17, 0.13], [-0.122, 0.68, 0.0], { bevel: 0.008 })
    .build();
}

/** Slew ring, turret, bearing plates and the actuator arm. Origin: the pivot. Turns with the azimuth. */
export function turretGeometry(): BufferGeometry {
  const ring = COLUMN_TOP - PIVOT_HEIGHT;
  const builder = new GeometryBuilder()
    .cylinder(0.148, 0.03, [0, ring + 0.135, 0], 'y', { segments: 40 })
    .box([0.42, 0.024, 0.27], [0, ring + 0.16, 0])
    .cylinder(0.034, 0.47, [0, 0, 0], 'x', { segments: 24 });
  for (const side of [-1, 1] as const) {
    builder
      .box([0.02, 0.2, 0.17], [side * 0.175, -0.1, 0])
      .cylinder(0.088, 0.036, [side * 0.175, 0, 0], 'x', { segments: 36 })
      .cylinder(0.062, 0.05, [side * 0.175, 0, 0], 'x', { segments: 30 })
      .box([0.09, 0.13, 0.012], [side * 0.135, ring + 0.23, 0], { bevel: 0.002 })
      // Arm that carries the lower end of the actuator behind the column.
      .box([0.016, 0.52, 0.05], [side * 0.05, -0.41, 0.228], { turn: [-0.31, 0, 0] })
      .box([0.016, 0.05, 0.2], [side * 0.05, ring + 0.15, 0.115]);
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2;
      builder.bolt([side * 0.193, Math.cos(angle) * 0.074, Math.sin(angle) * 0.074], 'x', side, 0.0068);
    }
    builder.bolt([side * 0.058, ACTUATOR.base.y, ACTUATOR.base.z], 'x', side, 0.016);
    for (const z of [-0.09, 0.09]) builder.bolt([side * 0.125, ring + 0.172, z], 'y', 1, 0.01);
  }
  return builder.cylinder(0.014, 0.12, [0, ACTUATOR.base.y, ACTUATOR.base.z], 'x', { segments: 16 }).build();
}

/** Painted drive housings: slew gear, worm housing and both motors. Origin: the pivot. */
export function driveGeometry(): BufferGeometry {
  const y = COLUMN_TOP - PIVOT_HEIGHT + 0.058;
  const builder = new GeometryBuilder()
    .cylinder(0.168, 0.105, [0, y, 0], 'y', { segments: 48 })
    .cylinder(0.176, 0.016, [0, y + 0.044, 0], 'y', { segments: 48 })
    .cylinder(0.176, 0.016, [0, y - 0.044, 0], 'y', { segments: 48 })
    .cylinder(0.056, 0.31, [0, y, -0.172], 'x', { segments: 28 })
    .box([0.17, 0.094, 0.1], [0, y, -0.13], { bevel: 0.012 })
    .cylinder(0.064, 0.02, [0.16, y, -0.172], 'x')
    .cylinder(0.064, 0.02, [-0.16, y, -0.172], 'x')
    .cylinder(0.047, 0.19, [0.262, y, -0.172], 'x')
    .cylinder(0.05, 0.03, [0.366, y, -0.172], 'x')
    .box([0.06, 0.034, 0.05], [0.262, y + 0.055, -0.172], { bevel: 0.005 });
  for (let i = 0; i < 5; i += 1) builder.cylinder(0.0505, 0.007, [0.2 + i * 0.031, y, -0.172], 'x', { segments: 24 });
  return builder.build();
}

/** Loop that carries the cables from the moving frame down to the column. Origin: the pivot. */
export function turretCableGeometry(): BufferGeometry {
  const ring = COLUMN_TOP - PIVOT_HEIGHT;
  return new GeometryBuilder()
    .tube([[0.12, -0.035, 0.05], [0.115, -0.06, 0.13], [0.11, -0.2, 0.17], [0.1, -0.31, 0.19], [0.05, -0.4, 0.17], [-0.02, ring - 0.09, 0.125]], 0.009, 40)
    .build();
}

/** Outer tube of the elevation actuator with its motor. Origin: lower end, pointing up. */
export function actuatorBodyGeometry(): BufferGeometry {
  return new GeometryBuilder()
    .cylinder(0.031, 0.6, [0, 0.4, 0], 'y', { segments: 26 })
    .cylinder(0.037, 0.05, [0, 0.69, 0], 'y', { segments: 26 })
    .box([0.075, 0.12, 0.088], [0, 0.06, 0], { bevel: 0.01 })
    .cylinder(0.034, 0.19, [0, 0.15, 0.072], 'y', { segments: 24 })
    .cylinder(0.037, 0.018, [0, 0.25, 0.072], 'y', { segments: 24 })
    .build();
}

/** Polished rod of the actuator. Origin: upper end on the panel frame, pointing down. */
export function actuatorRodGeometry(): BufferGeometry {
  return new GeometryBuilder().cylinder(0.016, 0.6, [0, 0.3, 0], 'y', { segments: 22 }).cylinder(0.026, 0.045, [0, 0, 0], 'x', { segments: 22 }).build();
}

/** Torque tube, rails, braces and brackets behind the modules. Origin: the elevation axis. */
export function mountingFrameGeometry(modulesPerTracker: number): BufferGeometry {
  const { width } = arraySize(modulesPerTracker);
  const pitch = MODULE.width + MODULE.gap;
  const railLength = MODULE.height * 0.9;
  const builder = new GeometryBuilder()
    .box([width - 0.16, TUBE, TUBE], [0, 0, 0], { bevel: 0.012 })
    .box([0.56, 0.05, 0.05], [0, ACTUATOR.rod.y, RAIL_Z], { bevel: 0.005 });
  for (const side of [-1, 1] as const) {
    builder
      .box([0.006, 0.11, 0.11], [side * (width / 2 - 0.08), 0, 0], { bevel: 0.002 })
      .box([0.01, 0.075, 0.07], [side * 0.03, ACTUATOR.rod.y, ACTUATOR.rod.z], { bevel: 0.003 })
      .bolt([side * 0.035, ACTUATOR.rod.y, ACTUATOR.rod.z], 'x', side, 0.013);
  }
  for (let m = 0; m < modulesPerTracker; m += 1) {
    const centre = (m - (modulesPerTracker - 1) / 2) * pitch;
    for (const side of [-1, 1] as const) {
      const x = centre + side * MODULE.width * 0.27;
      // Open C-profile: a web and two flanges.
      builder
        .box([0.005, railLength, RAIL.depth], [x - RAIL.width / 2, 0, RAIL_Z], { bevel: 0 })
        .box([RAIL.width, railLength, 0.005], [x, 0, RAIL_Z - RAIL.depth / 2 + 0.0025], { bevel: 0 })
        .box([RAIL.width, railLength, 0.005], [x, 0, RAIL_Z + RAIL.depth / 2 - 0.0025], { bevel: 0 });
      // Saddle that clamps the rail onto the torque tube.
      builder.box([0.085, 0.17, 0.007], [x, 0, -TUBE / 2 - 0.001], { bevel: 0.002 });
      for (const y of [-0.066, 0.066]) {
        builder.cylinder(0.006, TUBE + 0.03, [x + 0.027, y, 0.006], 'z', { segments: 10 }).cylinder(0.006, TUBE + 0.03, [x - 0.027, y, 0.006], 'z', { segments: 10 });
      }
      builder.box([0.085, 0.16, 0.008], [x, 0, TUBE / 2 + 0.006], { bevel: 0.002 });
      for (const y of [-0.066, 0.066]) builder.bolt([x + 0.027, y, TUBE / 2 + 0.01], 'z', 1, 0.0085).bolt([x - 0.027, y, TUBE / 2 + 0.01], 'z', 1, 0.0085);
      // Diagonal strut from the tube to the outer part of the rail.
      for (const end of [-1, 1] as const) {
        builder
          .box([0.022, 0.4, 0.004], [x + RAIL.width / 2 - 0.004, end * 0.23, -0.015], { turn: [-end * 0.17, 0, 0], bevel: 0 })
          .bolt([x + RAIL.width / 2 - 0.004, end * 0.41, -0.043], 'z', 1, 0.007);
      }
    }
  }
  return builder.build();
}

/** Clamps that hold the module frames. They are the only fasteners visible from the front. */
export function moduleClampGeometry(modulesPerTracker: number): BufferGeometry {
  const pitch = MODULE.width + MODULE.gap;
  const builder = new GeometryBuilder();
  for (let edge = 0; edge <= modulesPerTracker; edge += 1) {
    const x = (edge - modulesPerTracker / 2) * pitch;
    const outer = edge === 0 ? -1 : edge === modulesPerTracker ? 1 : 0;
    for (const y of [-0.62, 0.62]) {
      const centre = x - outer * 0.004;
      builder
        .box([outer === 0 ? 0.044 : 0.03, 0.062, 0.005], [centre, y, MODULE_FRONT_Z - 0.0025], { bevel: 0.0015 })
        .box([0.018, 0.062, MODULE.depth + 0.004], [x, y, -0.1275], { bevel: 0.001 })
        .bolt([centre, y, MODULE_FRONT_Z - 0.005], 'z', -1, 0.0072)
        .box([outer === 0 ? 0.56 : 0.3, 0.036, 0.03], [x - outer * 0.14, y, -0.0935], { bevel: 0.002 });
    }
  }
  return builder.build();
}

/** Cable harness along the torque tube. Origin: the elevation axis. */
export function frameCableGeometry(modulesPerTracker: number): BufferGeometry {
  const half = arraySize(modulesPerTracker).width / 2 - 0.16;
  const y = MODULE.height / 2 - 0.583;
  const builder = new GeometryBuilder().tube([[-half, -0.045, 0.058], [-half / 2, -0.056, 0.06], [0, -0.05, 0.06], [half / 2, -0.056, 0.06], [half, -0.045, 0.058]], 0.0075, 40);
  for (const side of [-1, 1] as const) {
    builder.tube([[side * 0.2, y, -0.092], [side * 0.225, y - 0.12, -0.088], [side * 0.222, 0.14, -0.03], [side * 0.215, 0.066, 0.05], [side * 0.2, -0.03, 0.062]], 0.0045, 36);
  }
  return builder.build();
}
