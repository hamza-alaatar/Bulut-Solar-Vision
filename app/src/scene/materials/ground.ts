import { MeshPhysicalMaterial, Vector2 } from 'three';
import { LINES_GLSL, NOISE_GLSL } from './glsl';

export interface GroundPattern {
  /** Tracker distance. The slab joints follow it. */
  pitch: number;
  /** Half size of the paved farm area. */
  halfWidth: number;
  halfDepth: number;
  /** Offset of the slab joints, so that masts stand in the middle of a slab. */
  offsetX: number;
  offsetZ: number;
  /** Centre of the controller cabinet. */
  cabinet: { x: number; z: number };
}

/** Dark sealed concrete with slab joints and a faint technical grid. Fades out into the backdrop. */
export function createGroundMaterial({ pitch, halfWidth, halfDepth, offsetX, offsetZ, cabinet }: GroundPattern): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({ color: '#ffffff', metalness: 0, roughness: 0.95, specularIntensity: 0.22, transparent: true });
  const uniforms = { uHalf: { value: new Vector2(halfWidth, halfDepth) }, uOffset: { value: new Vector2(offsetX, offsetZ) }, uPitch: { value: pitch }, uCabinet: { value: new Vector2(cabinet.x, cabinet.z) } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vGround;\nuniform vec2 uHalf;\nuniform vec2 uOffset;\nuniform float uPitch;\nuniform vec2 uCabinet;\n${NOISE_GLSL}\n${LINES_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 pixel = max(fwidth(vGround), vec2(1e-5));
        vec2 slabPoint = vGround - uOffset;
        float mottle = bsvFbm(vec3(vGround * 1.3, 0.0));
        float speckle = bsvNoise(vec3(vGround * 34.0, 4.0));
        vec2 edge = abs(vGround) - uHalf;
        float outside = max(edge.x, edge.y);
        float paved = 1.0 - smoothstep(-0.02, 0.02, outside);

        float joint = max(bsvLines(slabPoint.x, uPitch, 0.022, pixel.x), bsvLines(slabPoint.y, uPitch, 0.022, pixel.y));
        float fine = max(bsvLines(slabPoint.x, uPitch / 6.0, 0.008, pixel.x), bsvLines(slabPoint.y, uPitch / 6.0, 0.008, pixel.y));
        float border = clamp(1.0 - (abs(outside) - 0.012) / max(pixel.x, pixel.y), 0.0, 1.0);

        float slab = bsvHash(vec3(floor(slabPoint / uPitch), 2.0));
        vec3 base = mix(vec3(0.0095, 0.0165, 0.0285), vec3(0.0215, 0.0355, 0.06) * (0.9 + 0.2 * slab), paved);
        base *= 0.88 + 0.24 * mottle + 0.14 * (speckle - 0.5);
        base = mix(base, base * 0.35, joint * paved);

        // Soft shade where the arrays, the plinths and the cabinet hide the sky.
        vec2 mast = (fract(slabPoint / uPitch) - 0.5) * uPitch;
        vec2 plinth = abs(mast) - 0.48;
        float toPlinth = length(max(plinth, 0.0));
        float shade = 0.42 * exp(-dot(mast, mast) * 0.55) + 0.5 * exp(-toPlinth * 9.0);
        vec2 toCabinet = max(abs(vGround - uCabinet) - vec2(1.12, 0.45), 0.0);
        base *= (1.0 - shade * paved) * (1.0 - 0.65 * exp(-length(toCabinet) * 4.5));
        diffuseColor.rgb = base;
        diffuseColor.a = 1.0 - smoothstep(length(uHalf) + 0.5, length(uHalf) + 9.0, length(vGround));`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `totalEmissiveRadiance += vec3(0.05, 0.085, 0.14) * (fine * 0.16 + joint * 0.3 * (1.0 - paved * 0.4));
        totalEmissiveRadiance += vec3(0.09, 0.3, 0.52) * border * 0.2;`,
      );
  };
  return material;
}
