import { describe, expect, it } from "vitest";
import { background as backgroundDefaults } from "../config/background";
import { coloring as coloringDefaults } from "../config/coloring";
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
    expect(config.background).toEqual(backgroundDefaults);
    // bloom/tone keys survive untouched
    expect(config.post.toneContrast).toBe(1.25);
    // missing glow knobs backfilled from the declared defaults
    expect(config.coloring.widthBoost).toBe(coloringDefaults.widthBoost);
    expect(config.coloring.turnSharpness).toBe(coloringDefaults.turnSharpness);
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
    expect(coloring.turnSharpness).toBe(coloringDefaults.turnSharpness);
  });

  it("backfills from the live slice defaults — no hand-synced copies in this module", () => {
    const config = normalizeConfig({ seed: "x", coloring: {} }) as unknown as Record<
      string,
      Record<string, unknown>
    >;
    expect(config.background).toEqual(backgroundDefaults);
    for (const key of ["widthBoost", "turnBoost", "turnSharpness"] as const) {
      expect(config.coloring[key]).toBe(coloringDefaults[key]);
    }
  });

  it("backfills a pre-lines-era snapshot's lines sub-seed from flow — look preserved", () => {
    const legacy = {
      seed: "old",
      subSeeds: { flow: "old:flow", color: "old:color", post: "old:post" },
    };
    const config = normalizeConfig(legacy);
    expect(config.subSeeds.lines).toBe("old:flow");
    // input not mutated
    expect((legacy.subSeeds as Record<string, unknown>).lines).toBeUndefined();
  });

  it("keeps an existing lines sub-seed untouched", () => {
    const modern = {
      seed: "new",
      subSeeds: { flow: "n:flow", lines: "n:lines", color: "n:color", post: "n:post" },
    };
    expect(normalizeConfig(modern).subSeeds.lines).toBe("n:lines");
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
