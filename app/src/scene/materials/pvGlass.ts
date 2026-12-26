import { MeshPhysicalMaterial } from 'three';
import { MODULE } from '../farmLayout';
import { LINES_GLSL, NOISE_GLSL } from './glsl';

/**
 * Photovoltaic laminate: 6 x 12 monocrystalline cells with cut corners, five
 * busbars and fine contact fingers under glass. Everything is computed per pixel
 * in metres, so it stays sharp from the overview down to a single cell.
 */
const CELLS_GLSL = /* glsl */ `
varying vec2 vPv;
varying float vModule;
varying vec3 vAxisX;
varying vec3 vAxisY;
${NOISE_GLSL}
${LINES_GLSL}

const float PITCH = 0.15925;
const float CELL = 0.15675;
const vec2 HALF_CELLS = vec2(3.0, 6.0);

struct Laminate { vec3 color; float metalness; float roughness; };

Laminate bsvLaminate(vec2 p, float module) {
  vec2 pixel = max(fwidth(p), vec2(1e-5));
  float px = max(pixel.x, pixel.y);
  vec2 field = HALF_CELLS * PITCH;

  // Cell area: inside the field, outside the gaps, minus the cut corners.
  vec2 inField = clamp((field - abs(p)) / pixel + 0.5, 0.0, 1.0);
  float gap = PITCH - CELL;
  float cell = inField.x * inField.y * (1.0 - bsvLines(p.x, PITCH, gap, pixel.x)) * (1.0 - bsvLines(p.y, PITCH, gap, pixel.y));
  vec2 local = abs(fract(p / PITCH) - 0.5) * PITCH;
  float corner = (local.x + local.y - (CELL - 0.0135)) * 0.7071;
  cell *= clamp(0.5 - corner / px, 0.0, 1.0);

  // Every wafer has its own tone, and every module its own batch.
  vec2 id = floor(p / PITCH);
  float tone = bsvHash(vec3(id, module));
  float tint = bsvHash(vec3(id.yx + 31.0, module + 5.0));
  float batch = bsvHash(vec3(module, 3.0, 9.0));
  vec3 silicon = mix(vec3(0.0065, 0.0155, 0.052), vec3(0.0115, 0.028, 0.09), tone * 0.65 + batch * 0.35);
  silicon = mix(silicon, silicon * vec3(1.18, 0.96, 1.1), tint * 0.5);
  // The coating is slightly thinner towards the wafer edge.
  float edge = max(local.x, local.y) / (0.5 * CELL);
  silicon *= 1.0 + 0.28 * smoothstep(0.72, 1.0, edge);

  // Printed silver fingers and soldered ribbons.
  float finger = bsvLines(p.y, 0.00155, 0.00009, pixel.y) * cell;
  float busbar = bsvLines(p.x - PITCH * 0.1, PITCH * 0.2, 0.00135, pixel.x) * inField.x * clamp((field.y + 0.012 - abs(p.y)) / pixel.y, 0.0, 1.0);
  float ribbon = clamp((0.0026 - abs(abs(p.y) - field.y - 0.0125)) / pixel.y + 0.5, 0.0, 1.0) * clamp((field.x - 0.014 - abs(p.x)) / pixel.x, 0.0, 1.0);
  float silver = clamp(max(busbar, ribbon) + finger * 0.18, 0.0, 1.0);

  // Light backsheet between the cells, seen through the glass.
  vec3 backsheet = vec3(0.105, 0.15, 0.235);
  Laminate result;
  result.color = mix(backsheet, silicon, cell);
  result.color = mix(result.color, vec3(0.27, 0.34, 0.46), silver);
  result.metalness = mix(0.18 * cell, 0.8, silver);
  result.roughness = mix(mix(0.75, 0.55, cell), 0.45, silver);

  // Light that scatters in the laminate next to the frame: a pale rim around a dark centre.
  vec2 rim = vec2(${(MODULE.width / 2).toFixed(4)}, ${(MODULE.height / 2).toFixed(4)}) - abs(p);
  float sheen = exp(-min(rim.x, rim.y) * 16.0) + 0.42 * exp(-min(rim.x, rim.y) * 5.0);
  result.color += vec3(0.07, 0.14, 0.27) * sheen * (0.75 + 0.5 * batch);

  // A trace of dust, denser along the lower edge where rain leaves it.
  float dust = bsvFbm(vec3(p * 5.0, module * 1.7)) * (0.35 + 0.9 * smoothstep(-0.4, -1.0, p.y));
  result.color = mix(result.color, vec3(0.3, 0.29, 0.27), dust * 0.035);
  result.roughness += dust * 0.05;
  return result;
}
`;

export function createPvGlassMaterial(): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({ color: '#ffffff', metalness: 1, roughness: 1, clearcoat: 1, clearcoatRoughness: 0.07, ior: 1.5, specularIntensity: 0.12 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPv;\nvarying float vModule;\nvarying vec3 vAxisX;\nvarying vec3 vAxisY;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPv = position.xy;
        vModule = float(gl_InstanceID);
        mat3 moduleToView = mat3(modelViewMatrix) * mat3(instanceMatrix);
        vAxisX = moduleToView[0];
        vAxisY = moduleToView[1];`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${CELLS_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nLaminate laminate = bsvLaminate(vPv, vModule);\ndiffuseColor.rgb = laminate.color;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = laminate.roughness;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = laminate.metalness;')
      // Real glass is never perfectly flat: each module leans and bows by a fraction of a degree.
      .replace(
        '#include <clearcoat_normal_fragment_begin>',
        `vec2 lean = vec2(bsvHash(vec3(vModule, 1.0, 2.0)), bsvHash(vec3(vModule, 7.0, 4.0))) - 0.5;
        vec2 bow = vPv * vec2(0.13, 0.05) + lean * 0.05;
        bow += (vec2(bsvNoise(vec3(vPv * 3.1, vModule)), bsvNoise(vec3(vPv * 3.1 + 40.0, vModule))) - 0.5) * 0.012;
        vec3 clearcoatNormal = normalize(nonPerturbedNormal + vAxisX * bow.x + vAxisY * bow.y);`,
      );
  };
  return material;
}
