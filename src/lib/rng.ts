export interface Rng {
  (): number;
  collect(n: number): number[];
}

export function hashString(str: string): number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  const rng = (): number => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.collect = (n: number): number[] => Array.from({ length: n }, rng);
  return rng;
}

/** Image seed → per-category sub-seed string (`flow`, `color`, `post`). */
export function subSeed(seed: string, category: "flow" | "color" | "post"): string {
  return `${seed}:${category}`;
}

/**
 * Per-Stage RNG stream derived from a sub-seed and a stable Stage name.
 * Distinct name → distinct stream; consuming one stream never affects another.
 */
export function deriveRng(sub: string, stageName: string): Rng {
  return mulberry32(hashString(`${sub}:${stageName}`));
}

/** Fresh random seed string — only for reroll buttons / new snapshots. */
export function randomSeed(): string {
  return Math.random().toString(36).slice(2, 10);
}
