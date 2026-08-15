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
    expect(config.post.lineOpacity).toBe(0.55);
    expect(config.post.bloomIntensity).toBe(0.5);
    expect(config.background).toEqual({ hue: 230, lightness: 5.5 });
    // bloom/tone keys survive untouched
    expect(config.post.toneContrast).toBe(1.25);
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
    expect(normalizeConfig(modern).post.lineOpacity).toBe(1);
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
