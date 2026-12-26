import { AdditiveBlending, CylinderGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import type { VirtualPose } from '../../core/tracking/virtualPose';
import { poseToDirection } from '../orientation';

const RAY_LENGTH = 1.7;
const RAY_START = 0.4;
const UP = new Vector3(0, 1, 0);
const { smoothstep } = MathUtils;

/**
 * A ray that ends at the sensor head and shows where the light comes from, and
 * the simulated sun itself when its position is known.
 */
export class LightGuide extends Group {
  private readonly ray: Mesh<CylinderGeometry, ShaderMaterial>;
  private readonly sun: Mesh<SphereGeometry, MeshBasicMaterial>;
  private readonly direction = new Vector3();
  private readonly towardsCamera = new Vector3();

  constructor(private readonly sunDistance: number) {
    super();
    this.ray = new Mesh(
      new CylinderGeometry(0.018, 0.008, RAY_LENGTH, 12, 1, true).translate(0, RAY_START + RAY_LENGTH / 2, 0),
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uLevel: { value: 0 } },
        vertexShader: /* glsl */ `
          varying float vAlong;
          varying float vFacing;
          void main() {
            vAlong = position.y;
            vec4 view = modelViewMatrix * vec4(position, 1.0);
            vFacing = dot(normalize(normalMatrix * normal), normalize(-view.xyz));
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uLevel;
          varying float vAlong;
          varying float vFacing;
          void main() {
            float t = (vAlong - ${RAY_START.toFixed(2)}) / ${RAY_LENGTH.toFixed(2)};
            // Rounded in both directions, so the dashes stay smooth in the close-up of the sensors.
            float phase = fract((vAlong + uTime * 0.6) * 4.0);
            float dash = smoothstep(0.38, 0.52, phase) * smoothstep(1.0, 0.9, phase);
            float facing = smoothstep(0.1, 0.85, abs(vFacing));
            float level = dash * facing * smoothstep(1.0, 0.55, t) * uLevel;
            gl_FragColor = vec4(vec3(1.0, 0.42, 0.07) * level * 1.1, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.ray.renderOrder = 8;
    this.sun = new Mesh(new SphereGeometry(0.26, 32, 20), new MeshBasicMaterial({ color: '#ffb45e' }));
    this.sun.material.color.multiplyScalar(5);
    this.add(this.ray, this.sun);
  }

  update(head: Vector3, light: VirtualPose | null, sun: VirtualPose | null, camera: Vector3, deltaSeconds: number): void {
    const { uTime, uLevel } = this.ray.material.uniforms as { uTime: { value: number }; uLevel: { value: number } };
    uTime.value += deltaSeconds;
    uLevel.value += ((light ? 1 : 0) - uLevel.value) * (1 - Math.exp(-6 * deltaSeconds));
    this.ray.position.copy(head);
    if (light) this.ray.quaternion.setFromUnitVectors(UP, this.direction.set(...poseToDirection(light)));
    this.sun.visible = false;
    if (!sun) return;
    this.sun.position.set(...poseToDirection(sun));
    // A sun behind the viewer is not in the picture. Without this it would hang in front of the panels.
    const behind = smoothstep(this.towardsCamera.copy(camera).normalize().dot(this.sun.position), 0.85, 0.9);
    this.sun.scale.setScalar(Math.max(0.001, 1 - behind));
    this.sun.visible = behind < 1;
    this.sun.position.multiplyScalar(this.sunDistance);
  }

  override dispose(): void {
    for (const mesh of [this.ray, this.sun]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
