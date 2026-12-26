import { CanvasTexture, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, type BufferGeometry, type Material } from 'three';
import { CABINET, cabinetBodyGeometry, cabinetDarkGeometry, cabinetSteelGeometry } from '../geometry/equipment';
import type { SceneMaterials } from '../materials/surfaces';

export interface CabinetReadout {
  source: string;
  status: string;
  rate: string;
  live: boolean;
  current: boolean;
}

/** Controller cabinet. Its display shows the real state of the data source, nothing invented. */
export class Cabinet extends Group {
  private readonly canvas = document.createElement('canvas');
  private readonly texture = new CanvasTexture(this.canvas);
  private readonly screenMaterial = new MeshBasicMaterial({ map: this.texture });
  private readonly lamp = new MeshBasicMaterial({ color: '#35d0a5' });
  private readonly owned: (BufferGeometry | Material)[] = [];
  private shown = '';

  constructor(materials: SceneMaterials) {
    super();
    this.canvas.width = 720;
    this.canvas.height = 208;
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;
    const front = -CABINET.depth / 2 - 0.036;
    const screen = new PlaneGeometry(1.25, 0.361).rotateY(Math.PI).translate(0.36, CABINET.base + CABINET.height * 0.72, front);
    const lamp = new PlaneGeometry(0.05, 0.014).rotateY(Math.PI).translate(-0.5, CABINET.base + CABINET.height * 0.79, front + 0.0005);
    for (const [geometry, material, shadow] of [
      [cabinetBodyGeometry(), materials.cabinet, true],
      [cabinetSteelGeometry(), materials.galvanized, true],
      [cabinetDarkGeometry(), materials.polymer, true],
      [screen, this.screenMaterial, false],
      [lamp, this.lamp, false],
    ] as const) {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = shadow;
      mesh.receiveShadow = shadow;
      this.owned.push(geometry);
      this.add(mesh);
    }
    this.owned.push(this.screenMaterial, this.lamp);
  }

  show(readout: CabinetReadout): void {
    const key = JSON.stringify(readout);
    const context = this.canvas.getContext('2d');
    if (key === this.shown || !context) return;
    this.shown = key;
    this.lamp.color.set(readout.current ? '#35d0a5' : '#f5a93b');
    const font = (weight: number, size: number) => `${weight} ${size}px 'Inter Variable', system-ui, sans-serif`;
    context.fillStyle = '#04070b';
    context.fillRect(0, 0, 720, 208);
    context.fillStyle = '#8fa2b8';
    context.font = font(500, 27);
    context.fillText('ESP32 SENSOR NODE', 34, 56);
    context.fillStyle = readout.live ? '#2fd3e6' : '#f5a93b';
    context.font = font(650, 62);
    context.fillText(readout.source, 34, 126, 420);
    context.fillStyle = '#d7e0ea';
    context.font = font(450, 30);
    context.fillText(readout.status, 34, 176, 400);
    context.textAlign = 'right';
    context.fillStyle = '#f2f5f9';
    context.font = font(400, 62);
    context.fillText(readout.rate, 686, 126);
    context.fillStyle = '#8fa2b8';
    context.font = font(450, 27);
    context.fillText('packets / s', 686, 174);
    context.textAlign = 'left';
    this.texture.needsUpdate = true;
  }

  override dispose(): void {
    this.texture.dispose();
    for (const resource of this.owned) resource.dispose();
  }
}
