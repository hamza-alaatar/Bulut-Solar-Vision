import { AdditiveBlending, Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2, type PerspectiveCamera } from 'three';
import type { VirtualPose } from '../../core/tracking/virtualPose';
import { RAD } from '../orientation';

const GLOW_GLSL = /* glsl */ `
  uniform vec2 uGlow;
  uniform float uGlowLevel;
  uniform float uAspect;
  /** Warm light that spreads from the side of the sun. */
  vec3 warmGlow(vec2 uv) {
    // On a tall picture the glow keeps its size relative to the width, or it would cover everything.
    float away = length((uv - uGlow) * vec2(uAspect, 1.0)) * max(1.0, 1.5 / uAspect);
    return (vec3(1.0, 0.46, 0.15) * exp(-away * away * 7.0) * 0.32 + vec3(0.62, 0.27, 0.11) * exp(-away * 2.6) * 0.16) * uGlowLevel;
  }
`;

const SCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }`;

/**
 * Dark studio backdrop with a warm glow on the side of the light, as in the
 * reference image. Drawn behind everything, directly in screen space.
 */
export class Backdrop extends Mesh<PlaneGeometry, ShaderMaterial> {
  private readonly haze: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor() {
    super(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uGlow: { value: new Vector2(1.1, 0.95) },
          uGlowLevel: { value: 1 },
          uHorizon: { value: 2 },
          uAspect: { value: 16 / 9 },
          uBase: { value: new Color('#141b26') },
          uLift: { value: new Color('#222f42') },
        },
        vertexShader: SCREEN_VERTEX,
        fragmentShader: /* glsl */ `
          ${GLOW_GLSL}
          uniform float uHorizon;
          uniform vec3 uBase;
          uniform vec3 uLift;
          varying vec2 vUv;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          void main() {
            vec2 centre = (vUv - vec2(0.6, 0.52)) * vec2(uAspect, 1.0);
            vec3 color = mix(uLift, uBase, smoothstep(0.1, 1.05, length(centre)));

            // Above the horizon the air is a little brighter.
            float above = vUv.y - uHorizon;
            vec3 dusk = mix(vec3(0.034, 0.048, 0.074), vec3(0.012, 0.02, 0.036), smoothstep(0.0, 0.6, above));
            color = mix(color, dusk, smoothstep(-0.12, 0.05, above));
            color += vec3(0.012, 0.016, 0.022) * exp(-abs(above) * 9.0);

            color += warmGlow(vUv);
            color *= 1.0 + (hash(gl_FragCoord.xy) - 0.5) * 0.05;
            gl_FragColor = vec4(color, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = -1000;

    // The same glow as a thin haze in front of the farm, so the scene and its backdrop share one air.
    this.haze = new Mesh(
      this.geometry,
      new ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: AdditiveBlending,
        uniforms: this.material.uniforms,
        vertexShader: SCREEN_VERTEX,
        fragmentShader: /* glsl */ `
          ${GLOW_GLSL}
          varying vec2 vUv;
          void main() {
            gl_FragColor = vec4(warmGlow(vUv) * 0.24, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.haze.frustumCulled = false;
    this.haze.renderOrder = 1000;
    this.add(this.haze);
  }

  /** Moves the glow to the side of the light and the horizon to its real height. */
  update(camera: PerspectiveCamera, light: VirtualPose, brightness: number): void {
    const m = camera.matrixWorld.elements;
    const [forwardX, forwardY, forwardZ] = [-(m[8]), -(m[9]), -(m[10])];
    const flat = Math.hypot(forwardX, forwardZ);
    // Straight from above there is no forward direction left, so use the top edge of the picture instead.
    const [aheadX, aheadZ] = flat > 0.05 ? [forwardX / flat, forwardZ / flat] : [m[4], m[6]];
    const [lightX, lightZ] = [Math.sin(light.az * RAD), -Math.cos(light.az * RAD)];
    const ahead = lightX * aheadX + lightZ * aheadZ;
    const right = lightX * -aheadZ + lightZ * aheadX;
    const { uGlow, uGlowLevel, uHorizon, uAspect } = this.material.uniforms as Record<string, { value: unknown }>;
    (uGlow?.value as Vector2).set(0.5 + 0.63 * right, 0.72 + 0.4 * ahead);
    if (uGlowLevel) uGlowLevel.value = (0.35 + 0.65 * Math.min(1, Math.max(0, 0.9 + ahead))) * brightness;
    if (uAspect) uAspect.value = camera.aspect;
    // Height of the horizon in the picture: a far point straight ahead, at the height of the camera.
    const slope = -forwardY / Math.max(flat, 1e-3);
    const p = camera.projectionMatrix.elements;
    if (uHorizon) uHorizon.value = 0.5 + 0.5 * ((p[5]) * slope - (p[9]));
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.haze.material.dispose();
  }
}
