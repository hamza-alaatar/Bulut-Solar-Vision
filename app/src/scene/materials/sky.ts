import { DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, LinearSRGBColorSpace, RGBAFormat, RepeatWrapping } from 'three';

const WIDTH = 512;
const HEIGHT = 256;
const RAD = Math.PI / 180;

type Color = readonly [number, number, number];

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: Color, b: Color, t: number): Color => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function valueNoise(x: number, y: number, period: number): number {
  const hash = (i: number, j: number) => {
    const s = Math.sin((((i % period) + period) % period) * 127.1 + j * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, y - j)];
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}

/** Soft rectangular light in the sky, like a studio softbox. Angles in degrees. */
const softbox = (az: number, el: number, centreAz: number, centreEl: number, halfAz: number, halfEl: number, blur: number): number => {
  const turn = Math.abs(((az - centreAz + 540) % 360) - 180);
  return (1 - smooth(halfAz - blur, halfAz + blur, turn)) * (1 - smooth(halfEl - blur, halfEl + blur, Math.abs(el - centreEl)));
};

/**
 * A dusk sky with a warm horizon under the sun and cool light opposite to it.
 * Computed here, so no image has to be licensed, stored or downloaded. It is
 * used for reflections and ambient light and is never shown directly.
 *
 * @param sunAzimuth virtual azimuth of the warm horizon in degrees
 */
export function createSkyTexture(sunAzimuth: number): DataTexture {
  const data = new Uint16Array(WIDTH * HEIGHT * 4);
  for (let row = 0; row < HEIGHT; row += 1) {
    const el = ((row + 0.5) / HEIGHT - 0.5) * 180;
    for (let column = 0; column < WIDTH; column += 1) {
      const phi = ((column + 0.5) / WIDTH - 0.5) * 2 * Math.PI;
      const az = Math.atan2(Math.cos(phi), -Math.sin(phi)) / RAD;
      const away = Math.abs(((az - sunAzimuth + 540) % 360) - 180);

      const height = Math.max(0, el) / 90;
      let color: Color = mix([0.24, 0.34, 0.5], [0.035, 0.07, 0.15], smooth(0, 0.7, height));
      const streak = valueNoise((az / 360) * 24 + 40, el * 0.16, 24) * 0.6 + valueNoise((az / 360) * 60 + 90, el * 0.42, 60) * 0.4;
      color = mix(color, [0.62, 0.72, 0.88], 0.42 * smooth(0.5, 0.85, streak) * (1 - smooth(18, 55, el)));

      const glow = Math.exp(-((away / 46) ** 2)) * Math.exp(-((Math.max(0, el) / 15) ** 2));
      color = [color[0] + 2.4 * glow, color[1] + 1.2 * glow, color[2] + 0.5 * glow];
      // Two cool softboxes draw the bright edges on glass and metal.
      const cool = 0.85 * softbox(az, el, sunAzimuth + 74, 34, 26, 6, 9) + 1.9 * softbox(az, el, sunAzimuth + 165, 52, 32, 9, 7);
      color = [color[0] + cool * 0.5, color[1] + cool * 0.8, color[2] + cool * 1.25];

      // Below the horizon: dark ground with a little light bounced near the sun.
      const bounce = 0.05 * Math.exp(-((away / 70) ** 2));
      const [r, g, b] = mix(color, [0.05 + bounce, 0.066 + bounce * 0.6, 0.095 + bounce * 0.25], smooth(1.5, -4, el));
      const i = (row * WIDTH + column) * 4;
      data[i] = DataUtils.toHalfFloat(r);
      data[i + 1] = DataUtils.toHalfFloat(g);
      data[i + 2] = DataUtils.toHalfFloat(b);
      data[i + 3] = DataUtils.toHalfFloat(1);
    }
  }
  const texture = new DataTexture(data, WIDTH, HEIGHT, RGBAFormat, HalfFloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.colorSpace = LinearSRGBColorSpace;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.wrapS = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}
