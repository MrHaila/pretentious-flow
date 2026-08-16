import { reactive } from "vue";
import { CANVAS_ASPECT, type ReflowAttractor, type ReflowConfig } from "../../pipeline/schemas";

/** Aspect-scaled distance to an attractor in min-dimension units. */
export function attractorDist(a: ReflowAttractor, x: number, y: number): number {
  return Math.hypot((x - a.x) * CANVAS_ASPECT, y - a.y);
}

/**
 * Grabbable attractor under a field point, if any: candidates are attractors
 * whose influence circle contains the point; the selected one takes priority,
 * otherwise the smallest d/R ratio wins.
 */
export function hitTestAttractor(
  attractors: ReflowAttractor[],
  x: number,
  y: number,
  selected: number | null,
): number | null {
  let best: number | null = null;
  let bestRatio = Infinity;
  for (let i = 0; i < attractors.length; i++) {
    const a = attractors[i]!;
    const ratio = attractorDist(a, x, y) / a.radius;
    if (ratio > 1) continue;
    if (i === selected) return i;
    if (ratio < bestRatio) {
      bestRatio = ratio;
      best = i;
    }
  }
  return best;
}

/** Shared Re-flow editor state: which attractor row/circle is selected. */
export const attractorSelection = reactive<{ index: number | null }>({ index: null });

/**
 * Randomize the whole attractor list (the list is regenerated, never walked
 * control-by-control): 0–4 attractors with ~25% chance of none; radius 8–30%
 * of the min dimension; strength 0.3–2.2 (attract-only); mixed-chirality swirl;
 * position uniform over the canvas with a small margin.
 */
export function randomAttractors(rng: () => number = Math.random): ReflowConfig {
  const count = rng() < 0.25 ? 0 : 1 + Math.floor(rng() * 4);
  const attractors: ReflowAttractor[] = [];
  for (let i = 0; i < count; i++) {
    attractors.push({
      x: 0.05 + rng() * 0.9,
      y: 0.05 + rng() * 0.9,
      radius: 0.08 + rng() * 0.22,
      strength: 0.3 + rng() * 1.9,
      swirl: rng() * 2 - 1,
    });
  }
  return { attractors };
}
