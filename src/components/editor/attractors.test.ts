import { describe, expect, it } from "vitest";
import { deriveRng } from "../../lib/rng";
import type { ReflowAttractor } from "../../pipeline/schemas";
import { attractorDist, hitTestAttractor, randomAttractors } from "./attractors";

function seq(values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length]!;
}

describe("attractorDist", () => {
  it("measures in min-dimension units: y offsets count 1:1, x offsets scale by aspect", () => {
    const a: ReflowAttractor = { x: 0.5, y: 0.5, radius: 0.2, strength: 1, swirl: 0 };
    expect(attractorDist(a, 0.5, 0.7)).toBeCloseTo(0.2, 12);
    expect(attractorDist(a, 0.6, 0.5)).toBeCloseTo((0.1 * 16) / 9, 12);
  });
});

describe("hitTestAttractor", () => {
  const a = (x: number, y: number, radius = 0.2): ReflowAttractor => ({
    x,
    y,
    radius,
    strength: 1,
    swirl: 0,
  });

  it("returns null when every influence circle misses", () => {
    expect(hitTestAttractor([a(0.2, 0.2)], 0.9, 0.9, null)).toBeNull();
  });

  it("grabs anywhere inside an influence circle, not just near the dot", () => {
    expect(hitTestAttractor([a(0.5, 0.5, 0.2)], 0.55, 0.55, null)).toBe(0);
  });

  it("smallest d/R wins when circles overlap", () => {
    // near a's center, on b's rim: a has the smaller ratio
    const list = [a(0.3, 0.5, 0.1), a(0.6, 0.5, 0.6)];
    expect(hitTestAttractor(list, 0.32, 0.5, null)).toBe(0);
  });

  it("the selected attractor takes priority over a smaller ratio", () => {
    const list = [a(0.3, 0.5, 0.1), a(0.6, 0.5, 0.6)];
    expect(hitTestAttractor(list, 0.32, 0.5, 1)).toBe(1);
  });

  it("the selected attractor still loses outside its own circle", () => {
    const list = [a(0.3, 0.5, 0.1), a(0.6, 0.5, 0.6)];
    expect(hitTestAttractor(list, 0.32, 0.5, 0)).toBe(0); // inside its own circle anyway
    expect(hitTestAttractor(list, 0.85, 0.5, 0)).toBe(1); // only b's circle contains it
  });
});

describe("randomAttractors", () => {
  it("is deterministic for a fixed rng stream", () => {
    const gen = () => randomAttractors(deriveRng("fixed:flow", "reflow"));
    expect(gen()).toEqual(gen());
  });

  it("produces 0–4 attractors, all knobs inside the spec ranges", () => {
    for (let run = 0; run < 200; run++) {
      const { attractors } = randomAttractors(seq([0.01, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]));
      expect(attractors.length).toBeLessThanOrEqual(4);
      for (const a of attractors) {
        expect(a.radius).toBeGreaterThanOrEqual(0.08);
        expect(a.radius).toBeLessThanOrEqual(0.3);
        expect(a.strength).toBeGreaterThanOrEqual(0.3);
        expect(a.strength).toBeLessThanOrEqual(2.2);
        expect(a.swirl).toBeGreaterThanOrEqual(-1);
        expect(a.swirl).toBeLessThanOrEqual(1);
        // position over the canvas with a small margin
        expect(a.x).toBeGreaterThan(0);
        expect(a.x).toBeLessThan(1);
        expect(a.y).toBeGreaterThan(0);
        expect(a.y).toBeLessThan(1);
      }
    }
  });

  it("can produce an empty list (~25% outcome)", () => {
    const outs = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const r = (i % 8) / 8 + 0.01; // 0.01, 0.135, 0.26 … — some < 0.25, most ≥
      // second draw 0.0 → 1 + floor(0·4) = 1 attractor when non-empty
      outs.add(randomAttractors(seq([r, 0.0, 0.0, 0.0, 0.0, 0.0])).attractors.length);
    }
    expect(outs.has(0)).toBe(true);
    expect(outs.has(1)).toBe(true);
  });
});
