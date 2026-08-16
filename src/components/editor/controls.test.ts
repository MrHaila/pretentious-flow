import { describe, expect, it } from "vitest";
import { panelHint, randomizeSlice, stageControls, controlBySlice } from "./controls";

// deterministic rng: cycles evenly spaced values in [0,1)
function sequenceRng(values: number[]): () => number {
  let i = 0;
  return () => values[i++ % values.length];
}

describe("stageControls", () => {
  it("covers all eight stages in pipeline order", () => {
    expect(stageControls.map((s) => s.slice)).toEqual([
      "flowField",
      "seedPoints",
      "pathTracing",
      "mask",
      "coloring",
      "post",
      "dither",
      "background",
    ]);
  });

  it("numbers the pixel stages Post FX, Dither, Background last", () => {
    const titles = Object.fromEntries(stageControls.map((s) => [s.slice, s.title]));
    expect(titles.post).toBe("6 Post FX");
    expect(titles.dither).toBe("7 Dither");
    expect(titles.background).toBe("8 Background");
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
      dither: { algorithm: "none", grid: 0.5, levels: 6 },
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

describe("panelHint", () => {
  it("no stage hint claims release semantics for non-slider controls", () => {
    // only range controls draft-then-commit; selects and randomize apply
    // immediately, so a hint must scope itself to sliders if present
    for (const stage of stageControls) {
      const hint = panelHint(stage);
      if (hint === null) continue;
      expect(hint.toLowerCase(), stage.slice).toContain("slider");
    }
  });

  it("a stage without range controls gets no hint at all", () => {
    expect(
      panelHint({
        slice: "mask",
        title: "test",
        controls: [
          { type: "select", key: "shape", label: "shape", options: ["oval"] },
          { type: "color", key: "tint", label: "tint" },
        ],
      }),
    ).toBeNull();
  });

  it("a stage with range controls gets the slider hint", () => {
    expect(
      panelHint({
        slice: "post",
        title: "test",
        controls: [
          { type: "range", key: "bloomIntensity", label: "bloom", min: 0, max: 1, step: 0.02 },
        ],
      }),
    ).toBe("slider changes apply on release");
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

  it("dither randomize picks a listed algorithm — none included", () => {
    const next = randomizeSlice(
      "dither",
      controlBySlice("dither"),
      sequenceRng([0.0, 0.5, 0.5]),
    ) as { algorithm: string; grid: number; levels: number };
    expect(next.algorithm).toBe("none");
    expect(next.grid).toBeGreaterThanOrEqual(0.05);
    expect(next.grid).toBeLessThanOrEqual(1);
    expect(next.levels).toBeGreaterThanOrEqual(2);
    expect(next.levels).toBeLessThanOrEqual(16);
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
