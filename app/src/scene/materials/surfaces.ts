import { CanvasTexture, MeshPhysicalMaterial, MeshStandardMaterial, SRGBColorSpace, type MeshStandardMaterialParameters } from 'three';
import { NOISE_GLSL } from './glsl';
import { createPvGlassMaterial } from './pvGlass';

interface Grain {
  /** Pattern size as repetitions per metre. */
  scale: number;
  /** Strength of the tone and roughness variation. */
  tone: number;
  roughness: number;
  /** Extra shader code. May change `diffuseColor`; `grainPoint` and `grain` are available. */
  extra?: string;
}

/** Standard material with a solid, procedural grain in the object's own space. Needs no texture. */
function grained(parameters: MeshStandardMaterialParameters, { scale, tone, roughness, extra = '' }: Grain): MeshStandardMaterial {
  const material = new MeshStandardMaterial(parameters);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrain;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrain = position + float(gl_InstanceID) * 3.7;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGrain;\n${NOISE_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 grainPoint = vGrain * ${scale.toFixed(2)};
        float grain = bsvFbm(grainPoint) - 0.5;
        diffuseColor.rgb *= 1.0 + grain * ${tone.toFixed(3)};
        ${extra}`,
      )
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + grain * ${roughness.toFixed(3)}, 0.05, 1.0);`);
  };
  material.customProgramCacheKey = () => `grain:${scale}:${tone}:${roughness}:${extra}`;
  return material;
}

/** Four sensors: a pale ceramic disc with the winding track of a real LDR. */
function createLdrTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = '#e4cfa4';
    context.fillRect(0, 0, 128, 128);
    context.strokeStyle = '#8c3a1d';
    context.lineWidth = 7;
    context.lineJoin = 'round';
    context.beginPath();
    for (let i = 0; i < 7; i += 1) {
      const y = 28 + i * 12;
      const [from, to] = i % 2 === 0 ? [30, 98] : [98, 30];
      context.lineTo(from, y);
      context.lineTo(to, y);
    }
    context.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** One set of materials for the whole scene. */
export function createMaterials() {
  const ldrTexture = createLdrTexture();
  const materials = {
    pvGlass: createPvGlassMaterial(),
    aluminium: new MeshStandardMaterial({ color: '#98a1ac', metalness: 0.82, roughness: 0.52 }),
    backsheet: new MeshStandardMaterial({ color: '#d3d9df', metalness: 0, roughness: 0.62 }),
    label: new MeshStandardMaterial({ color: '#eef1f4', metalness: 0, roughness: 0.5 }),
    galvanized: grained(
      { color: '#9aa3ad', metalness: 0.8, roughness: 0.5 },
      {
        scale: 34,
        tone: 0.16,
        roughness: 0.22,
        // Crystal "spangle" typical of hot-dip galvanising.
        extra: 'diffuseColor.rgb *= 0.95 + 0.1 * bsvHash(floor(grainPoint * 2.6 + bsvNoise(grainPoint * 3.0) * 1.8));',
      },
    ),
    zinc: new MeshStandardMaterial({ color: '#d2d8de', metalness: 1, roughness: 0.2 }),
    concrete: grained(
      { color: '#6a727c', metalness: 0, roughness: 0.94 },
      // Cast concrete: soft clouds, fine sand and a few small air holes.
      { scale: 5, tone: 0.34, roughness: 0.1, extra: 'diffuseColor.rgb *= (0.93 + 0.14 * bsvNoise(grainPoint * 60.0)) * (1.0 - 0.4 * smoothstep(0.86, 0.93, bsvNoise(grainPoint * 13.0)));' },
    ),
    drive: grained({ color: '#2c3947', metalness: 0.35, roughness: 0.44 }, { scale: 60, tone: 0.12, roughness: 0.16 }),
    cabinet: grained({ color: '#1c3f7c', metalness: 0.2, roughness: 0.4 }, { scale: 22, tone: 0.12, roughness: 0.14 }),
    polymer: new MeshStandardMaterial({ color: '#14171b', metalness: 0, roughness: 0.55 }),
    enclosure: new MeshStandardMaterial({ color: '#a9b0b6', metalness: 0, roughness: 0.5 }),
    lid: new MeshPhysicalMaterial({ color: '#cfe4f2', metalness: 0, roughness: 0.06, transparent: true, opacity: 0.16, clearcoat: 1, depthWrite: false }),
    circuitBoard: new MeshStandardMaterial({ color: '#10233a', metalness: 0.1, roughness: 0.5 }),
    chipShield: new MeshStandardMaterial({ color: '#c8cdd2', metalness: 0.9, roughness: 0.32 }),
    sensor: new MeshPhysicalMaterial({ map: ldrTexture, metalness: 0, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.08 }),
  };
  return {
    ...materials,
    dispose() {
      ldrTexture.dispose();
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}

export type SceneMaterials = ReturnType<typeof createMaterials>;
