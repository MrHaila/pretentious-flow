import { describe, expect, it } from "vitest";
import { stageSlices } from "../pipeline/registry";
import type { SliceKnob } from "./declarations";
import { knobsBySlice, randomizeKnobs, randomizeSlice, sliceDefaults } from "./declarations";

// deterministic rng: cycles evenly spaced values in [0,1)
function sequenceRng(values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length];
}

const DRAWS = [0, 0.13, 0.31, 0.5, 0.77, 0.99];

describe("declarations", () => {
  it("declares every knob key in its slice's config defaults — one source, no drift", () => {
    for (const slice of stageSlices) {
      const defaults = sliceDefaults[slice] as unknown as Record<string, unknown>;
      for (const knob of knobsBySlice[slice]) {
        expect(defaults, `${slice}.${knob.key}`).toHaveProperty(knob.key);
      }
    }
  });

  it("declares a usable random range on every range knob", () => {
    for (const slice of stageSlices) {
      for (const knob of knobsBySlice[slice]) {
        if (knob.type !== "range") continue;
        expect(knob.random.min, `${slice}.${knob.key}.min`).toBeLessThan(knob.random.max);
        expect(knob.random.step, `${slice}.${knob.key}.step`).toBeGreaterThan(0);
      }
    }
  });
});

describe("randomizeSlice", () => {
  it("keeps every randomized value inside its declared random range and on its step grid", () => {
    for (let run = 0; run < 50; run++) {
      for (const slice of stageSlices) {
        const current = sliceDefaults[slice] as unknown as Record<string, unknown>;
        const next = randomizeSlice(slice, current, Math.random);
        for (const knob of knobsBySlice[slice]) {
          if (knob.type !== "range") continue;
          const v = next[knob.key] as number;
          expect(v).toBeGreaterThanOrEqual(knob.random.min);
          expect(v).toBeLessThanOrEqual(knob.random.max);
          const steps = (v - knob.random.min) / knob.random.step;
          expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
        }
      }
    }
  });

  it("picks only listed select options", () => {
    const current = sliceDefaults.flowField as unknown as Record<string, unknown>;
    const next = randomizeSlice("flowField", current, sequenceRng([0.99]));
    expect(["value", "perlin"]).toContain(next.noise);
  });

  it("randomizes the background to a dark color within its declared lightness range", () => {
    const lightness = knobsBySlice.background.find((k) => k.key === "lightness");
    if (lightness?.type !== "range") throw new Error("background.lightness must be a range knob");
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      const current = sliceDefaults.background as unknown as Record<string, unknown>;
      const next = randomizeSlice("background", current, sequenceRng([r, 1 - r])) as {
        hue: number;
        lightness: number;
      };
      expect(next.hue).toBeGreaterThanOrEqual(0);
      expect(next.hue).toBeLessThanOrEqual(360);
      expect(next.lightness).toBeGreaterThanOrEqual(lightness.random.min);
      expect(next.lightness).toBeLessThanOrEqual(lightness.random.max);
    }
  });

  it("is deterministic for a given rng", () => {
    const a = randomizeSlice(
      "mask",
      sliceDefaults.mask as unknown as Record<string, unknown>,
      sequenceRng([0.1, 0.9, 0.5]),
    );
    const b = randomizeSlice(
      "mask",
      sliceDefaults.mask as unknown as Record<string, unknown>,
      sequenceRng([0.1, 0.9, 0.5]),
    );
    expect(a).toEqual(b);
  });
});

describe("generation semantics are independent of editor ranges", () => {
  it("changing a knob's slider min/max/step does not change what randomize draws", () => {
    for (const slice of stageSlices) {
      const knobs = knobsBySlice[slice];
      const tweaked: SliceKnob[] = knobs.map((knob) =>
        knob.type === "range" ? { ...knob, min: -42, max: 9999, step: 7 } : knob,
      );
      const current = sliceDefaults[slice] as unknown as Record<string, unknown>;
      expect(randomizeKnobs(tweaked, current, sequenceRng(DRAWS)), slice).toEqual(
        randomizeKnobs(knobs, current, sequenceRng(DRAWS)),
      );
    }
  });
});
