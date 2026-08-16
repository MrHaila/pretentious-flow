import { describe, expect, it } from "vitest";
import { normalizeConfig } from "./normalize";

describe("normalizeConfig", () => {
  it("maps a legacy rasterize-era config to the Background pipeline", () => {
    const legacy = {
      seed: "old",
      subSeeds: { flow: "f", color: "c", post: "p" },
      flowField: {},
      seedPoints: {},
      pathTracing: {},
      mask: {},
      coloring: {},
      rasterize: { opacity: 0.55 },
      post: {
        background: "#0a0a10",
        bloomIntensity: 0.5,
        bloomRadius: 8,
        bloomThreshold: 0.58,
        toneContrast: 1.25,
        tonePivot: 0.5,
      },
    };
    const config = normalizeConfig(legacy) as unknown as Record<string, Record<string, unknown>>;
    expect(config.rasterize).toBeUndefined();
    expect(config.post.background).toBeUndefined();
    expect(config.post.lineOpacity).toBeUndefined();
    expect(config.post.bloomIntensity).toBe(0.5);
    expect(config.background).toEqual({ hue: 230, lightness: 5.5 });
    // bloom/tone keys survive untouched
    expect(config.post.toneContrast).toBe(1.25);
    // missing glow knobs backfilled
    expect(config.coloring.widthBoost).toBe(0);
    expect(config.coloring.turnSharpness).toBe(5);
  });

  it("keeps a modern config as-is apart from copying", () => {
    const modern = {
      seed: "new",
      subSeeds: { flow: "f", color: "c", post: "p" },
      background: { hue: 10, lightness: 8 },
      post: {
        lineOpacity: 1,
        bloomIntensity: 0,
        bloomRadius: 2,
        bloomThreshold: 0.5,
        toneContrast: 1,
        tonePivot: 0.5,
      },
    };
    expect(normalizeConfig(modern).background).toEqual({ hue: 10, lightness: 8 });
    // retired knob stripped, siblings intact
    const post = normalizeConfig(modern).post as unknown as Record<string, unknown>;
    expect(post.lineOpacity).toBeUndefined();
    expect(post.bloomIntensity).toBe(0);
  });

  it("backfills only missing glow knobs on a glow-era snapshot", () => {
    const glowEra = {
      seed: "g",
      coloring: { hueBase: 10, widthBoost: 40, turnBoost: 30 },
    };
    const coloring = normalizeConfig(glowEra).coloring as unknown as Record<string, unknown>;
    expect(coloring.widthBoost).toBe(40);
    expect(coloring.turnBoost).toBe(30);
    expect(coloring.turnSharpness).toBe(5);
  });

  it("backfills the reflow stage on pre-reflow snapshots", () => {
    const legacy = { seed: "old", reflow: undefined, coloring: {} };
    const config = normalizeConfig(legacy) as unknown as Record<string, { attractors: unknown[] }>;
    expect(Array.isArray(config.reflow?.attractors)).toBe(true);
    expect(config.reflow.attractors.length).toBe(1);
    expect(config.reflow.attractors[0]).toEqual({
      x: 0.5,
      y: 0.5,
      radius: 0.2,
      strength: 1,
      swirl: 0.6,
    });
  });

  it("keeps an existing reflow slice untouched", () => {
    const modern = {
      seed: "new",
      reflow: { attractors: [{ x: 0.1, y: 0.2, radius: 0.3, strength: -1, swirl: 0 }] },
    };
    expect(normalizeConfig(modern).reflow).toEqual({
      attractors: [{ x: 0.1, y: 0.2, radius: 0.3, strength: -1, swirl: 0 }],
    });
  });

  it("does not mutate the input", () => {
    const legacy = { seed: "x", post: { background: "#000" }, rasterize: { opacity: 0.4 } };
    normalizeConfig(legacy as unknown as Record<string, unknown>);
    expect(legacy).toEqual({
      seed: "x",
      post: { background: "#000" },
      rasterize: { opacity: 0.4 },
    });
  });
});
