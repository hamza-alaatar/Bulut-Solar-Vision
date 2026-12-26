import { AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Mesh, ShaderMaterial } from 'three';
import type { Conduit } from '../sitePlan';

const GLOW_HALF_WIDTH = 0.3;
const CORNER = 0.34;

type Vec = [number, number];

/** Cuts square corners at 45 degrees, like cable trenches in a technical drawing. */
function chamfer(points: readonly (readonly [number, number])[]): Vec[] {
  return points.flatMap((point, i): Vec[] => {
    const before = points[i - 1];
    const after = points[i + 1];
    if (!before || !after) return [[point[0], point[1]]];
    const towards = (other: readonly [number, number]): Vec => {
      const length = Math.hypot(other[0] - point[0], other[1] - point[1]);
      const cut = Math.min(CORNER, length / 2);
      return [point[0] + ((other[0] - point[0]) / length) * cut, point[1] + ((other[1] - point[1]) / length) * cut];
    };
    return [towards(before), towards(after)];
  });
}

/**
 * Luminous data lines on the ground. They illustrate how readings and the shared
 * orientation travel. They are not an electrical installation plan.
 */
export class Conduits extends Mesh<BufferGeometry, ShaderMaterial> {
  constructor(conduits: readonly Conduit[]) {
    const position: number[] = [];
    const lane: number[] = [];
    const tint: number[] = [];
    for (const { kind, points } of conduits) {
      const path = chamfer(points);
      const color = new Color(kind === 'sensor' ? '#25c8dc' : '#2f7dff');
      const directions = path.slice(1).map((point, i): Vec => {
        const from = path[i] as Vec;
        const length = Math.hypot(point[0] - from[0], point[1] - from[1]);
        return [(point[0] - from[0]) / length, (point[1] - from[1]) / length];
      });
      let travelled = 0;
      const sections = path.map((point, i) => {
        const a = directions[Math.max(0, i - 1)] as Vec;
        const b = directions[Math.min(directions.length - 1, i)] as Vec;
        const sum: Vec = [a[0] + b[0], a[1] + b[1]];
        const length = Math.hypot(...sum);
        const mitre: Vec = [-sum[1] / length, sum[0] / length];
        const stretch = 1 / Math.max(0.5, mitre[0] * -a[1] + mitre[1] * a[0]);
        if (i > 0) travelled += Math.hypot(point[0] - (path[i - 1] as Vec)[0], point[1] - (path[i - 1] as Vec)[1]);
        const offset = GLOW_HALF_WIDTH * stretch;
        return { left: [point[0] + mitre[0] * offset, point[1] + mitre[1] * offset] as Vec, right: [point[0] - mitre[0] * offset, point[1] - mitre[1] * offset] as Vec, travelled };
      });
      sections.slice(1).forEach((to, i) => {
        const from = sections[i];
        if (!from) return;
        for (const [[x, z], across, along] of [
          [from.left, 1, from.travelled], [from.right, -1, from.travelled], [to.right, -1, to.travelled],
          [from.left, 1, from.travelled], [to.right, -1, to.travelled], [to.left, 1, to.travelled],
        ] as const) {
          position.push(x, 0, z);
          lane.push(across * GLOW_HALF_WIDTH, along);
          tint.push(color.r, color.g, color.b);
        }
      });
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
    geometry.setAttribute('lane', new Float32BufferAttribute(lane, 2));
    geometry.setAttribute('tint', new Float32BufferAttribute(tint, 3));

    super(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: 2,
        uniforms: { uTime: { value: 0 }, uActive: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute vec2 lane;
          attribute vec3 tint;
          varying vec2 vLane;
          varying vec3 vTint;
          void main() {
            vLane = lane;
            vTint = tint;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uActive;
          varying vec2 vLane;
          varying vec3 vTint;
          void main() {
            float across = abs(vLane.x);
            float pixel = max(fwidth(vLane.x), 1e-5);
            float core = clamp((0.008 - across) / pixel + 0.5, 0.0, 1.0) * min(1.0, 0.022 / pixel + 0.35);
            float glow = exp(-across * across * 190.0) * 0.2 + exp(-across * across * 38.0) * 0.07;
            glow *= smoothstep(${GLOW_HALF_WIDTH.toFixed(2)}, ${(GLOW_HALF_WIDTH * 0.6).toFixed(3)}, across);
            // Short packets of light travel along the line while data is arriving.
            float pulse = pow(0.5 + 0.5 * cos((vLane.y - uTime * 1.6) * 2.4), 14.0);
            float level = mix(0.12, 0.34 + 0.95 * pulse, uActive);
            gl_FragColor = vec4(vTint * (core * 1.5 + glow) * level, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.position.y = 0.012;
    this.renderOrder = 2;
  }

  advance(deltaSeconds: number, active: boolean): void {
    const { uTime, uActive } = this.material.uniforms as { uTime: { value: number }; uActive: { value: number } };
    if (active) uTime.value += deltaSeconds;
    uActive.value += ((active ? 1 : 0) - uActive.value) * (1 - Math.exp(-4 * deltaSeconds));
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
