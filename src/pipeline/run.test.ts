import { describe, expect, it } from "vitest";
import { PipelineCache, runGeometry } from "./run";
import type { Config } from "./schemas";

const base: Config = {
  seed: "test",
  subSeeds: { flow: "test:flow", color: "test:color", post: "test:post" },
  flowField: {
    noise: "value",
    scale: 3,
    bend: 1,
    octaves: 2,
    persistence: 0.65,
    angleOffsetDeg: 0,
  },
  seedPoints: { count: 50 },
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
  reflow: {
    attractors: [{ x: 0.5, y: 0.5, radius: 0.2, strength: 1, swirl: 0.6 }],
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
  background: { hue: 230, lightness: 5.5 },
  post: {
    bloomIntensity: 0.5,
    bloomRadius: 8,
    bloomThreshold: 0.58,
    toneContrast: 1.25,
    tonePivot: 0.5,
  },
};

describe("runGeometry", () => {
  it("is deterministic: same config → identical lines and colors", () => {
    const a = runGeometry(base);
    const b = runGeometry(base);
    expect(b.lines).toEqual(a.lines);
    expect(b.maskedLines).toEqual(a.maskedLines);
    expect(b.coloredLines).toEqual(a.coloredLines);
  });

  it("produces fewer masked than traced lines (origin cull)", () => {
    const run = runGeometry(base);
    expect(run.maskedLines.length).toBeGreaterThan(0);
    expect(run.maskedLines.length).toBeLessThan(run.lines.length);
  });

  it("assigns every colored line a color", () => {
    for (const line of runGeometry(base).coloredLines) {
      expect(line.color).toMatch(/^hsl\(/);
    }
  });

  it("keeps all points normalized", () => {
    const run = runGeometry(base);
    for (const line of run.lines) {
      for (const p of line.pts) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(1);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("downstream-only reruns", () => {
  it("reuses everything on an identical rerun", () => {
    const cache = new PipelineCache();
    const first = runGeometry(base, cache);
    expect(first.report.recomputed).toContain("field");
    const second = runGeometry(base, cache);
    expect(second.report.recomputed).toEqual([]);
    expect(second.report.reused).toEqual([
      "field",
      "seedPoints",
      "lines",
      "maskedLines",
      "reflowedLines",
      "coloredLines",
    ]);
    // identity, not just equality
    expect(second.lines).toBe(first.lines);
  });

  it("rerolling the color sub-seed recomputes only coloring downstream", () => {
    const cache = new PipelineCache();
    runGeometry(base, cache);
    const rerolled = runGeometry(
      { ...base, subSeeds: { ...base.subSeeds, color: "test:color:2" } },
      cache,
    );
    expect(rerolled.report.recomputed).toEqual(["coloredLines"]);
    expect(rerolled.report.reused).toContain("maskedLines");
  });

  it("a coloring knob change recomputes only coloring downstream", () => {
    const cache = new PipelineCache();
    runGeometry(base, cache);
    const run = runGeometry({ ...base, coloring: { ...base.coloring, hueBase: 40 } }, cache);
    expect(run.report.recomputed).toEqual(["coloredLines"]);
  });

  it("a flow-field knob change recomputes field, lines and mask but not seed points", () => {
    const cache = new PipelineCache();
    runGeometry(base, cache);
    const run = runGeometry({ ...base, flowField: { ...base.flowField, bend: 1.5 } }, cache);
    expect(run.report.recomputed).toEqual([
      "field",
      "lines",
      "maskedLines",
      "reflowedLines",
      "coloredLines",
    ]);
    expect(run.report.reused).toEqual(["seedPoints"]);
  });

  it("rerolling the flow sub-seed recomputes every geometry stage", () => {
    const cache = new PipelineCache();
    runGeometry(base, cache);
    const run = runGeometry(
      { ...base, subSeeds: { ...base.subSeeds, flow: "test:flow:2" } },
      cache,
    );
    expect(run.report.recomputed).toEqual([
      "field",
      "seedPoints",
      "lines",
      "maskedLines",
      "reflowedLines",
      "coloredLines",
    ]);
  });

  it("a seed-point count change recomputes seeds and everything downstream", () => {
    const cache = new PipelineCache();
    runGeometry(base, cache);
    const run = runGeometry({ ...base, seedPoints: { count: 120 } }, cache);
    expect(run.report.recomputed).toEqual([
      "seedPoints",
      "lines",
      "maskedLines",
      "reflowedLines",
      "coloredLines",
    ]);
    expect(run.report.reused).toEqual(["field"]);
  });

  it("a mask knob change recomputes mask, reflow and coloring only", () => {
    const cache = new PipelineCache();
    runGeometry(base, cache);
    const run = runGeometry({ ...base, mask: { ...base.mask, softness: 0.3 } }, cache);
    expect(run.report.recomputed).toEqual(["maskedLines", "reflowedLines", "coloredLines"]);
  });

  it("a reflow config change recomputes only reflow and coloring downstream", () => {
    const cache = new PipelineCache();
    runGeometry(base, cache);
    const run = runGeometry(
      {
        ...base,
        reflow: { attractors: [{ x: 0.5, y: 0.5, radius: 0.2, strength: 2, swirl: 0.6 }] },
      },
      cache,
    );
    expect(run.report.recomputed).toEqual(["reflowedLines", "coloredLines"]);
  });
});
