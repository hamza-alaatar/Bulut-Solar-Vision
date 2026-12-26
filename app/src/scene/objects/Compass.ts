import {
  AdditiveBlending,
  CanvasTexture,
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RingGeometry,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
  ShaderMaterial,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three';
import type { VirtualPose } from '../../core/tracking/virtualPose';
import { RAD } from '../orientation';

const DIAL_PIXELS = 1024;
/** Azimuth of each letter, see `headingOf`. */
const CARDINALS = [['S', 0], ['W', 90], ['N', 180], ['E', 270]] as const;

function canvasTexture(size: number, draw: (context: CanvasRenderingContext2D) => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (context) {
    context.translate(size / 2, size / 2);
    draw(context);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}

/** Rings and degree marks. The top of the picture becomes -Z on the ground. */
function drawDial(context: CanvasRenderingContext2D): void {
  const outer = DIAL_PIXELS / 2 - 8;
  context.fillStyle = 'rgb(8 14 22 / 0.62)';
  context.beginPath();
  context.arc(0, 0, outer, 0, 2 * Math.PI);
  context.fill();
  for (const [radius, width, color] of [[outer - 3, 4, 'rgb(150 190 230 / 0.85)'], [outer * 0.8, 2, 'rgb(150 190 230 / 0.35)'], [outer * 0.42, 2, 'rgb(150 190 230 / 0.3)']] as const) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.beginPath();
    context.arc(0, 0, radius, 0, 2 * Math.PI);
    context.stroke();
  }
  for (let degree = 0; degree < 360; degree += 5) {
    const [length, width, alpha] = degree % 90 === 0 ? [54, 7, 1] : degree % 30 === 0 ? [38, 4, 0.8] : [20, 2.5, 0.45];
    context.save();
    context.rotate(degree * RAD);
    context.strokeStyle = `rgb(200 222 245 / ${alpha})`;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(0, -outer + 10);
    context.lineTo(0, -outer + 10 + length);
    context.stroke();
    context.restore();
  }
}

/**
 * Compass on the ground. It shows the virtual coordinates of the scene. The
 * hardware has no magnetometer, so its directions are a convention and not headings.
 */
export class Compass extends Group {
  private readonly heading = new Group();
  private readonly wedge: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly sun = new Group();
  private readonly letters: Mesh[] = [];
  private readonly owned: (BufferGeometry | Material | Texture)[] = [];

  constructor(private readonly radius: number) {
    super();
    const dialTexture = canvasTexture(DIAL_PIXELS, drawDial);
    this.owned.push(dialTexture);
    this.flat(this, new CircleGeometry(radius, 96), new MeshBasicMaterial({ map: dialTexture, transparent: true, depthWrite: false }), 0.014, 3);

    for (const [letter, azimuth] of CARDINALS) {
      const texture = canvasTexture(128, (context) => {
        context.font = "600 92px 'Inter Variable', system-ui, sans-serif";
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillStyle = letter === 'N' ? '#5fe4f3' : '#f2f5f9';
        context.fillText(letter, 0, 6);
      });
      this.owned.push(texture);
      const mesh = this.flat(this, new PlaneGeometry(radius * 0.36, radius * 0.36), new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }), 0.02, 5);
      mesh.position.x = Math.sin(azimuth * RAD) * radius * 0.61;
      mesh.position.z = -Math.cos(azimuth * RAD) * radius * 0.61;
      this.letters.push(mesh);
    }

    // The virtual array seen from above: a bar with an arrow along its facing direction.
    const bar = new Shape();
    bar.moveTo(-radius * 0.26, -radius * 0.035).lineTo(radius * 0.26, -radius * 0.035).lineTo(radius * 0.26, radius * 0.035).lineTo(-radius * 0.26, radius * 0.035).closePath();
    const arrow = new Shape();
    arrow.moveTo(0, radius * 0.31).lineTo(radius * 0.085, radius * 0.12).lineTo(0, radius * 0.155).lineTo(-radius * 0.085, radius * 0.12).closePath();
    const headingMaterial = new MeshBasicMaterial({ color: '#2fd3e6', transparent: true, opacity: 0.95, depthWrite: false });
    this.flat(this.heading, new ShapeGeometry([bar, arrow]), headingMaterial, 0.024, 6);

    this.wedge = this.flat(
      this,
      new RingGeometry(radius * 0.12, radius * 0.985, 64, 1, Math.PI / 2 - 0.42, 0.84),
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uRadius: { value: radius } },
        vertexShader: /* glsl */ `
          varying vec2 vPoint;
          void main() {
            vPoint = position.xz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uLevel;
          uniform float uRadius;
          varying vec2 vPoint;
          void main() {
            float r = length(vPoint) / uRadius;
            float angle = abs(atan(vPoint.x, -vPoint.y));
            float cone = 1.0 - smoothstep(0.05, 0.4, angle);
            float line = 1.0 - smoothstep(0.004, 0.018, angle * r);
            // Light travels inwards, from the rim to the array.
            float wave = pow(0.5 + 0.5 * cos((r + uTime * 0.35) * 26.0), 6.0);
            // Dimmer where the letters are, so they stay readable under the light.
            float letters = smoothstep(0.42, 0.5, r) * (1.0 - smoothstep(0.72, 0.8, r));
            float level = (cone * (0.05 + 0.3 * r * r) * (0.55 + 0.45 * wave) + line * 0.55 * smoothstep(0.2, 0.5, r)) * (1.0 - 0.85 * letters);
            gl_FragColor = vec4(vec3(1.0, 0.56, 0.16) * level * uLevel * 1.5, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
      0.018,
      4,
    );

    // Known direction of the simulated sun, on the rim of the dial.
    const disc = new Mesh(new CircleGeometry(radius * 0.07, 40), new MeshBasicMaterial({ color: '#ffc46b', side: DoubleSide }));
    const halo = new Mesh(new RingGeometry(radius * 0.09, radius * 0.1, 48), new MeshBasicMaterial({ color: '#ffb04a', transparent: true, opacity: 0.8, side: DoubleSide }));
    for (const mesh of [disc, halo]) {
      this.owned.push(mesh.geometry, mesh.material);
      this.sun.add(mesh);
    }
    this.sun.rotation.x = -Math.PI / 2;
    this.add(this.heading, this.sun);
  }

  update(shown: VirtualPose, light: { pose: VirtualPose; known: boolean } | null, sun: VirtualPose | null, cameraAzimuth: number, deltaSeconds: number): void {
    this.heading.rotation.y = -shown.az * RAD;
    for (const letter of this.letters) letter.rotation.y = -(cameraAzimuth + 180) * RAD;
    const { uTime, uLevel } = this.wedge.material.uniforms as { uTime: { value: number }; uLevel: { value: number } };
    uTime.value += deltaSeconds;
    uLevel.value += ((light ? 1 : 0) - uLevel.value) * (1 - Math.exp(-6 * deltaSeconds));
    if (light) this.wedge.rotation.y = -light.pose.az * RAD;
    this.sun.visible = sun !== null;
    if (sun) this.sun.position.set(Math.sin(sun.az * RAD) * this.radius, 0.03, -Math.cos(sun.az * RAD) * this.radius);
  }

  override dispose(): void {
    for (const resource of this.owned) resource.dispose();
  }

  /** Adds a mesh that lies on the ground. The top of its picture points to -Z. */
  private flat<M extends Material>(parent: Group, geometry: BufferGeometry, material: M, height: number, order: number): Mesh<BufferGeometry, M> {
    const mesh = new Mesh(geometry.rotateX(-Math.PI / 2), material);
    mesh.position.y = height;
    mesh.renderOrder = order;
    this.owned.push(geometry, material);
    parent.add(mesh);
    return mesh;
  }
}
