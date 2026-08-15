import type { Rng } from "./rng";

const lerp = (a: number, b: number, t: number): number => a + t * (b - a);

/** Seeded value noise on a 256×256 lattice, smoothstep interpolation, [-1, 1]. */
export function makeValueNoise(rand: Rng): (x: number, y: number) => number {
  const n = 256;
  const g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i++) g[i] = rand() * 2 - 1;
  const fade = (t: number): number => t * t * (3 - 2 * t);
  const at = (ix: number, iy: number): number => g[(((iy % n) + n) % n) * n + (((ix % n) + n) % n)];
  return (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fade(fx);
    const v = fade(fy);
    return lerp(
      lerp(at(ix, iy), at(ix + 1, iy), u),
      lerp(at(ix, iy + 1), at(ix + 1, iy + 1), u),
      v,
    );
  };
}

/** Classic 2D Perlin noise with a seeded permutation table, [-1, 1]. */
export function makePerlin(rand: Rng): (x: number, y: number) => number {
  const p = new Uint8Array(512);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const grad = (h: number, x: number, y: number): number => {
    switch (h & 3) {
      case 0:
        return x + y;
      case 1:
        return -x + y;
      case 2:
        return x - y;
      default:
        return -x - y;
    }
  };
  return (x, y) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const xi = x0 & 255;
    const yi = y0 & 255;
    const fx = x - x0;
    const fy = y - y0;
    const u = fade(fx);
    const v = fade(fy);
    const a = p[xi] + yi;
    const b = p[xi + 1] + yi;
    return lerp(
      lerp(grad(p[a], fx, fy), grad(p[b], fx - 1, fy), u),
      lerp(grad(p[a + 1], fx, fy - 1), grad(p[b + 1], fx - 1, fy - 1), u),
      v,
    );
  };
}

export interface FbmConfig {
  scale: number;
  octaves: number;
  persistence: number;
}

/** Fractional Brownian motion over a base noise, amplitude-normalized to [-1, 1]. */
export function fbm(
  base: (x: number, y: number) => number,
  x: number,
  y: number,
  cfg: FbmConfig,
): number {
  let acc = 0;
  let amp = 1;
  let freq = cfg.scale;
  let total = 0;
  for (let o = 0; o < cfg.octaves; o++) {
    acc += base(x * freq, y * freq) * amp;
    total += amp;
    amp *= cfg.persistence;
    freq *= 2;
  }
  return acc / total;
}
