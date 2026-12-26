import { BoxGeometry, BufferGeometry, CatmullRomCurve3, CylinderGeometry, Euler, Float32BufferAttribute, Matrix4, Quaternion, TorusGeometry, TubeGeometry, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Axis = 'x' | 'y' | 'z';
export type Point = readonly [x: number, y: number, z: number];

const AXIS_ROTATION: Record<Axis, Point> = { x: [0, 0, Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0] };

/** Collects simple solids and merges them into one geometry, so one material costs one draw call. */
export class GeometryBuilder {
  private readonly parts: BufferGeometry[] = [];

  add(source: BufferGeometry, [x, y, z]: Point = [0, 0, 0], [rx, ry, rz]: Point = [0, 0, 0]): this {
    const geometry = source.index ? source.toNonIndexed() : source;
    for (const name of Object.keys(geometry.attributes)) if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
    geometry.clearGroups();
    geometry.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(1, 1, 1)));
    this.parts.push(geometry);
    return this;
  }

  /** A box with a small bevel, because real edges always catch some light. */
  box([w, h, d]: Point, at: Point, { bevel = 0.004, turn }: { bevel?: number; turn?: Point } = {}): this {
    const radius = Math.min(bevel, w / 2, h / 2, d / 2);
    return this.add(radius > 0 ? new RoundedBoxGeometry(w, h, d, 1, radius) : new BoxGeometry(w, h, d), at, turn);
  }

  cylinder(radius: number, length: number, at: Point, axis: Axis = 'y', { segments = 28, top = radius, turn }: { segments?: number; top?: number; turn?: Point } = {}): this {
    return this.add(new CylinderGeometry(top, radius, length, segments), at, turn ?? AXIS_ROTATION[axis]);
  }

  ring(radius: number, thickness: number, at: Point, axis: Axis = 'y'): this {
    const turn: Record<Axis, Point> = { x: [0, Math.PI / 2, 0], y: [Math.PI / 2, 0, 0], z: [0, 0, 0] };
    return this.add(new TorusGeometry(radius, thickness, 8, 32), at, turn[axis]);
  }

  /** Hexagon head on a washer. `at` is the surface the bolt sits on, `side` points away from it. */
  bolt([x, y, z]: Point, axis: Axis, side: 1 | -1, size = 0.012): this {
    const lift = (distance: number): Point => [x + (axis === 'x' ? side * distance : 0), y + (axis === 'y' ? side * distance : 0), z + (axis === 'z' ? side * distance : 0)];
    this.cylinder(size * 1.35, size * 0.3, lift(size * 0.15), axis, { segments: 14 });
    return this.cylinder(size, size * 0.8, lift(size * 0.7), axis, { segments: 6 });
  }

  tube(points: readonly Point[], radius: number, segments = 28): this {
    const curve = new CatmullRomCurve3(points.map((point) => new Vector3(...point)), false, 'catmullrom', 0.35);
    return this.add(new TubeGeometry(curve, segments, radius, 8));
  }

  /** Adds a flat quad. The corners run counter-clockwise when seen from the side the normal points to. */
  quad(corners: readonly [Point, Point, Point, Point]): this {
    const [a, b, c, d] = corners.map((corner) => new Vector3(...corner)) as [Vector3, Vector3, Vector3, Vector3];
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([a, b, c, a, c, d].flatMap((v) => [v.x, v.y, v.z]), 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(Array.from({ length: 6 }, () => [normal.x, normal.y, normal.z]).flat(), 3));
    this.parts.push(geometry);
    return this;
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.parts);
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    return merged;
  }
}
