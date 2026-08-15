import { beforeEach, describe, expect, it, vi } from "vitest";
import { PipelineCache, runPipeline } from "./run";
import { postStage } from "./stages/post";
import { backgroundStage } from "./stages/background";
import type { Config } from "./schemas";

vi.mock("./stages/post", () => ({
  postStage: vi.fn((): HTMLCanvasElement => ({ fake: "post" }) as unknown as HTMLCanvasElement),
}));
vi.mock("./stages/background", () => ({
  backgroundStage: vi.fn(
    (): HTMLCanvasElement => ({ fake: "background" }) as unknown as HTMLCanvasElement,
  ),
  backgroundColor: (hue: number, lightness: number): string => `hsl(${hue} 30% ${lightness}%)`,
  BACKGROUND_SATURATION: 30,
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
  background: { hue: 230, lightness: 5.5 },
  post: {
    lineOpacity: 0.7,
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
    vi.mocked(backgroundStage).mockClear();
    vi.mocked(postStage).mockClear();
  });

  it("reuses background and image on an identical rerun", () => {
    const cache = new PipelineCache();
    runPipeline(base, target, cache);
    const run = runPipeline(base, target, cache);
    expect(run.report.recomputed).toEqual([]);
    expect(backgroundStage).toHaveBeenCalledTimes(1);
    expect(postStage).toHaveBeenCalledTimes(1);
  });

  it("invalidates background and image when coloring changes", () => {
    const cache = new PipelineCache();
    runPipeline(base, target, cache);
    const run = runPipeline(
      { ...base, coloring: { ...base.coloring, lightness: 80 } },
      target,
      cache,
    );
    expect(run.report.recomputed).toEqual(["coloredLines", "background", "image"]);
    expect(backgroundStage).toHaveBeenCalledTimes(2);
    expect(postStage).toHaveBeenCalledTimes(2);
  });

  it("invalidates only image when a post knob changes", () => {
    const cache = new PipelineCache();
    runPipeline(base, target, cache);
    const run = runPipeline({ ...base, post: { ...base.post, toneContrast: 1.1 } }, target, cache);
    expect(run.report.recomputed).toEqual(["image"]);
    expect(backgroundStage).toHaveBeenCalledTimes(1);
    expect(postStage).toHaveBeenCalledTimes(2);
  });

  it("invalidates background and image when the background hue changes", () => {
    const cache = new PipelineCache();
    runPipeline(base, target, cache);
    const run = runPipeline(
      { ...base, background: { ...base.background, hue: 40 } },
      target,
      cache,
    );
    expect(run.report.recomputed).toEqual(["background", "image"]);
  });

  it("invalidates background and image when line opacity changes", () => {
    const cache = new PipelineCache();
    runPipeline(base, target, cache);
    const run = runPipeline({ ...base, post: { ...base.post, lineOpacity: 0.4 } }, target, cache);
    expect(run.report.recomputed).toEqual(["background", "image"]);
  });

  it("rerenders at different target dims", () => {
    const cache = new PipelineCache();
    runPipeline(base, target, cache);
    const run = runPipeline(base, { width: 128, height: 72 }, cache);
    expect(run.report.recomputed).toEqual(["background", "image"]);
  });
});
