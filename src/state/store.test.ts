import { describe, expect, it } from "vitest";
import { defaultConfig, randomConfig } from "./store";

describe("randomConfig", () => {
  it("keeps the full Config shape", () => {
    const cfg = randomConfig();
    expect(Object.keys(cfg).sort()).toEqual(Object.keys(defaultConfig()).sort());
    expect(cfg.subSeeds).toHaveProperty("flow");
    expect(cfg.subSeeds).toHaveProperty("color");
    expect(cfg.subSeeds).toHaveProperty("post");
  });

  it("derives fresh sub-seeds and a minted display name", () => {
    const base = defaultConfig();
    const cfg = randomConfig();
    expect(cfg.subSeeds.flow).not.toBe(base.subSeeds.flow);
    expect(cfg.subSeeds.color).not.toBe(base.subSeeds.color);
    expect(cfg.subSeeds.post).not.toBe(base.subSeeds.post);
    expect(cfg.seed).toMatch(/^[a-z]+-[a-z]+$/);
  });

  it("randomizes every stage slice away from the defaults (all-random)", () => {
    const base = defaultConfig();
    const cfg = randomConfig();
    const changed = (
      ["flowField", "seedPoints", "pathTracing", "mask", "coloring", "background", "post"] as const
    ).filter((slice) => JSON.stringify(cfg[slice]) !== JSON.stringify(base[slice]));
    // each slice has many knobs — the odds of ALL stages landing on defaults are nil
    expect(changed.length).toBe(7);
  });

  it("produces distinct configs on repeated calls (new randomness each time)", () => {
    expect(randomConfig()).not.toEqual(randomConfig());
  });
});
