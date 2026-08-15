import { beforeEach, describe, expect, it, vi } from "vitest";
import { PipelineCache, runPipeline } from "./run";
import { postStage } from "./stages/post";
import { rasterizeStage } from "./stages/rasterize";
import type { Config } from "./schemas";

vi.mock("./stages/post", () => ({
  postStage: vi.fn((): HTMLCanvasElement => ({ fake: "post" }) as unknown as HTMLCanvasElement),
}));
vi.mock("./stages/rasterize", () => ({
  rasterizeStage: vi.fn(
    (): HTMLCanvasElement => ({ fake: "raster" }) as unknown as HTMLCanvasElement,
  ),
  makeCanvas: (): HTMLCanvasElement => ({}) as unknown as HTMLCanvasElement,
  REFERENCE_WIDTH: 5120,
}));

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
  seedPoints: { count: 20 },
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

const target = { width: 64, height: 36 };

describe("runPipeline pixel-stage caching", () => {
  beforeEach(() => {
    vi.mocked(rasterizeStage).mockClear();
    vi.mocked(postStage).mockClear();
  });

  it("reuses raster and image on an identical rerun", () => {
    const cache = new PipelineCache();
    runPipeline(base, target, cache);
    const run = runPipeline(base, target, cache);
    expect(run.report.recomputed).toEqual([]);
    expect(rasterizeStage).toHaveBeenCalledTimes(1);
    expect(postStage).toHaveBeenCalledTimes(1);
  });

  it("invalidates raster and image when coloring changes (regression: stale image)", () => {
    const cache = new PipelineCache();
    runPipeline(base, target, cache);
    const run = runPipeline(
      { ...base, coloring: { ...base.coloring, lightness: 80 } },
      target,
      cache,
    );
    expect(run.report.recomputed).toEqual(["coloredLines", "raster", "image"]);
    expect(rasterizeStage).toHaveBeenCalledTimes(2);
    expect(postStage).toHaveBeenCalledTimes(2);
  });

  it("invalidates only image when a post knob changes", () => {
    const cache = new PipelineCache();
    runPipeline(base, target, cache);
    const run = runPipeline({ ...base, post: { ...base.post, toneContrast: 1.1 } }, target, cache);
    expect(run.report.recomputed).toEqual(["image"]);
    expect(rasterizeStage).toHaveBeenCalledTimes(1);
    expect(postStage).toHaveBeenCalledTimes(2);
  });

  it("rerenders at different target dims", () => {
    const cache = new PipelineCache();
    runPipeline(base, target, cache);
    const run = runPipeline(base, { width: 128, height: 72 }, cache);
    expect(run.report.recomputed).toEqual(["raster", "image"]);
  });
});
