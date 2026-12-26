/** Small shader helpers shared by the scene materials. */
export const NOISE_GLSL = /* glsl */ `
float bsvHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float bsvNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(bsvHash(i), bsvHash(i + vec3(1, 0, 0)), f.x), mix(bsvHash(i + vec3(0, 1, 0)), bsvHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(bsvHash(i + vec3(0, 0, 1)), bsvHash(i + vec3(1, 0, 1)), f.x), mix(bsvHash(i + vec3(0, 1, 1)), bsvHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float bsvFbm(vec3 p) {
  return 0.55 * bsvNoise(p) + 0.3 * bsvNoise(p * 2.03 + 11.3) + 0.15 * bsvNoise(p * 4.1 + 27.1);
}
`;

/**
 * Fraction of a pixel covered by lines that repeat every `period` and lie on its
 * multiples. The exact average over the pixel, so thin lines neither flicker nor
 * vanish at a distance: they turn into the right average tone.
 */
export const LINES_GLSL = /* glsl */ `
float bsvLines(float x, float period, float width, float pixel) {
  float w = width / period;
  float f = max(pixel / period, 1e-4);
  float p = x / period + 0.5 * w;
  float a = p + 0.5 * f;
  float b = p - 0.5 * f;
  return clamp((floor(a) * w + min(fract(a), w) - floor(b) * w - min(fract(b), w)) / f, 0.0, 1.0);
}
`;
