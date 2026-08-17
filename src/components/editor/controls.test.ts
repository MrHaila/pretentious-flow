import { describe, expect, it } from "vitest";
import { stageRegistry } from "../../pipeline/registry";
import { randomizeSlice, stageControls, controlBySlice } from "./controls";

// deterministic rng: cycles evenly spaced values in [0,1)
function sequenceRng(values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length];
}

describe("stageControls", () => {
  it("derives one row per registry Stage, in Pipeline order, numbered by position", () => {
    expect(stageControls).toHaveLength(stageRegistry.length);
    expect(stageControls.map((s) => s.slice)).toEqual(stageRegistry.map((s) => s.slice));
    for (let order = 0; order < stageRegistry.length; order++) {
      expect(stageControls[order].title).toBe(`${order + 1} ${stageRegistry[order].title}`);
    }
  });

  it("covers every registry slice exactly once", () => {
    const slices = stageControls.map((s) => s.slice);
    expect(new Set(slices).size).toBe(slices.length);
  });

  it("renders today's numbered titles — no user-visible change", () => {
    expect(stageControls.map((s) => s.title)).toEqual([
      "1 Flow Field",
      "2 Seed Points",
      "3 Path Tracing",
      "4 Mask",
      "5 Coloring",
      "6 FX",
      "7 Background",
    ]);
  });

  it("keeps each Stage's control keys, in order", () => {
    expect(
      Object.fromEntries(stageControls.map((s) => [s.slice, s.controls.map((c) => c.key)])),
    ).toEqual({
      flowField: ["noise", "scale", "bend", "octaves", "persistence", "angleOffsetDeg"],
      seedPoints: ["count"],
      pathTracing: ["maxWidth"],
      mask: ["shape", "size", "aspect", "falloff", "softness", "endVariance", "originCull"],
      coloring: [
        "hueBase",
        "hueRange",
        "mapScale",
        "saturation",
        "lightness",
        "widthBoost",
        "turnBoost",
        "turnSharpness",
      ],
      post: ["bloomIntensity", "bloomRadius", "bloomThreshold", "toneContrast", "tonePivot"],
      background: ["hue", "lightness"],
    });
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
      coloring: {
        hueBase: 210,
        hueRange: 120,
        mapScale: 2,
        saturation: 70,
        lightness: 60,
        widthBoost: 0,
        turnBoost: 0,
        turnSharpness: 5,
      },
      post: {
        bloomIntensity: 0.5,
        bloomRadius: 8,
        bloomThreshold: 0.58,
        toneContrast: 1.25,
        tonePivot: 0.5,
      },
      background: { hue: 230, lightness: 5.5 },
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

  it("randomizes the background to a dark color within the lightness range", () => {
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      const next = randomizeSlice(
        "background",
        { hue: 230, lightness: 5.5 },
        sequenceRng([r, 1 - r]),
      ) as { hue: number; lightness: number };
      expect(next.hue).toBeGreaterThanOrEqual(0);
      expect(next.hue).toBeLessThanOrEqual(360);
      expect(next.lightness).toBeGreaterThanOrEqual(2);
      expect(next.lightness).toBeLessThanOrEqual(20);
    }
  });

  it("is deterministic for a given rng", () => {
    const a = randomizeSlice("mask", controlBySlice("mask"), sequenceRng([0.1, 0.9, 0.5]));
    const b = randomizeSlice("mask", controlBySlice("mask"), sequenceRng([0.1, 0.9, 0.5]));
    expect(a).toEqual(b);
  });
});
