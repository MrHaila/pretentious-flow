import { describe, expect, it } from "vitest";
import { randomizeSlice, stageControls, controlBySlice } from "./controls";

// deterministic rng: cycles evenly spaced values in [0,1)
function sequenceRng(values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length];
}

describe("stageControls", () => {
  it("covers all seven stages in pipeline order", () => {
    expect(stageControls.map((s) => s.slice)).toEqual([
      "flowField",
      "seedPoints",
      "pathTracing",
      "mask",
      "coloring",
      "rasterize",
      "post",
    ]);
  });

  it("every control key exists in its config slice", () => {
    const sampleSlices: Record<string, Record<string, unknown>> = {
      flowField: {
        noise: "value",
        scale: 3,
        bend: 1,
        octaves: 2,
        persistence: 0.65,
        angleOffsetDeg: 0,
      },
      seedPoints: { count: 400 },
      pathTracing: { maxWidth: 12 },
      mask: {
        shape: "oval",
        size: 0.45,
        aspect: 1.15,
        falloff: "smoothstep",
        softness: 0.5,
        endVariance: 0.35,
        originCull: 0.97,
      },
      coloring: { hueBase: 210, hueRange: 120, mapScale: 2, saturation: 70, lightness: 60 },
      rasterize: { opacity: 0.7 },
      post: {
        background: "#0a0a10",
        bloomIntensity: 0.5,
        bloomRadius: 8,
        bloomThreshold: 0.58,
        toneContrast: 1.25,
        tonePivot: 0.5,
      },
    };
    for (const stage of stageControls) {
      const slice = sampleSlices[stage.slice];
      for (const control of stage.controls) {
        expect(slice, `${stage.slice}.${control.key}`).toHaveProperty(control.key);
      }
    }
  });
});

describe("randomizeSlice", () => {
  it("keeps every randomized value inside its control range and on its step grid", () => {
    for (let run = 0; run < 50; run++) {
      for (const stage of stageControls) {
        const current = controlBySlice(stage.slice); // shape probe via defaults
        const next = randomizeSlice(stage.slice, current, Math.random);
        for (const control of stage.controls) {
          if (control.type !== "range") continue;
          const v = next[control.key] as number;
          expect(v).toBeGreaterThanOrEqual(control.min);
          expect(v).toBeLessThanOrEqual(control.max);
          const steps = (v - control.min) / control.step;
          expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
        }
      }
    }
  });

  it("picks only listed select options", () => {
    const next = randomizeSlice("flowField", controlBySlice("flowField"), sequenceRng([0.99]));
    expect(["value", "perlin"]).toContain(next.noise);
  });

  it("leaves color controls and unlisted keys untouched", () => {
    const current = { ...controlBySlice("post"), background: "#0a0a10" };
    const next = randomizeSlice("post", current, sequenceRng([0.5]));
    expect(next.background).toBe("#0a0a10");
  });

  it("is deterministic for a given rng", () => {
    const a = randomizeSlice("mask", controlBySlice("mask"), sequenceRng([0.1, 0.9, 0.5]));
    const b = randomizeSlice("mask", controlBySlice("mask"), sequenceRng([0.1, 0.9, 0.5]));
    expect(a).toEqual(b);
  });
});
