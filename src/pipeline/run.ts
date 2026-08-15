import { deriveRng } from "../lib/rng";
import type { Line, Pt } from "../lib/types";
import { backgroundStage } from "./stages/background";
import { coloringStage } from "./stages/coloring";
import { flowFieldStage } from "./stages/flow-field";
import { maskStage } from "./stages/mask";
import { pathTracingStage } from "./stages/path-tracing";
import { postStage } from "./stages/post";
import { seedPointsStage } from "./stages/seed-points";
import type { Config, Dims } from "./schemas";
import type { Intermediates, RunReport, StageName } from "./intermediates";

type StageKey = string;

interface CacheEntry<T> {
  key: StageKey;
  output: T;
}

/** Cache of every Stage's named Intermediate; enables downstream-only reruns. */
export class PipelineCache {
  private entries = new Map<StageName, CacheEntry<unknown>>();

  get<T>(stage: StageName, key: StageKey): T | undefined {
    const entry = this.entries.get(stage);
    return entry && entry.key === key ? (entry.output as T) : undefined;
  }

  set<T>(stage: StageName, key: StageKey, output: T): T {
    this.entries.set(stage, { key, output });
    return output;
  }
}

const key = (...parts: unknown[]): string =>
  parts.map((p) => (typeof p === "string" ? p : JSON.stringify(p))).join("|");

/** Run one Stage against the cache, recording whether it recomputed or was reused. */
function tracker(cache: PipelineCache, report: RunReport) {
  return <T>(stage: StageName, k: StageKey, compute: () => T): T => {
    const hit = cache.get<T>(stage, k);
    if (hit !== undefined) {
      report.reused.push(stage);
      return hit;
    }
    const output = compute();
    cache.set(stage, k, output);
    report.recomputed.push(stage);
    return output;
  };
}

export interface GeometryRun {
  field: (x: number, y: number) => number;
  seedPoints: Pt[];
  lines: Line[];
  maskedLines: Line[];
  coloredLines: Line[];
  /** Cache key of the final geometry stage — chain into pixel-stage keys. */
  geoKey: StageKey;
  report: RunReport;
}

/** Runs Stages 1–5 (everything before pixels). Pure, cache-aware. */
export function runGeometry(config: Config, cache = new PipelineCache()): GeometryRun {
  const { subSeeds } = config;
  const report: RunReport = { recomputed: [], reused: [] };
  const track = tracker(cache, report);

  const fieldK = key(subSeeds.flow, "field", config.flowField);
  const field = track("field", fieldK, () =>
    flowFieldStage(config.flowField, deriveRng(subSeeds.flow, "field")),
  );

  const seedPointsK = key(subSeeds.flow, "seeds", config.seedPoints);
  const seedPoints = track("seedPoints", seedPointsK, () =>
    seedPointsStage(config.seedPoints, deriveRng(subSeeds.flow, "seeds")),
  );

  const linesK = key(fieldK, config.pathTracing);
  const lines = track("lines", linesK, () =>
    pathTracingStage(field, seedPoints, config.pathTracing, deriveRng(subSeeds.flow, "trace")),
  );

  const maskedK = key(linesK, config.mask);
  const maskedLines = track("maskedLines", maskedK, () =>
    maskStage(lines, config.mask, deriveRng(subSeeds.flow, "mask")),
  );

  const coloredK = key(maskedK, subSeeds.color, config.coloring);
  const coloredLines = track("coloredLines", coloredK, () =>
    coloringStage(maskedLines, config.coloring, deriveRng(subSeeds.color, "color")),
  );

  return {
    field,
    seedPoints,
    lines,
    maskedLines,
    coloredLines,
    geoKey: coloredK,
    report,
  };
}

export interface PipelineRun {
  intermediates: Intermediates;
  report: RunReport;
}

/** Runs the full Pipeline: Config + target dims → named Intermediates. */
export function runPipeline(
  config: Config,
  target: Dims,
  cache = new PipelineCache(),
): PipelineRun {
  const geo = runGeometry(config, cache);
  const report: RunReport = {
    recomputed: [...geo.report.recomputed],
    reused: [...geo.report.reused],
  };
  const track = tracker(cache, report);

  const bgK = key(geo.geoKey, config.background, config.post.lineOpacity, target);
  const background = track("background", bgK, () =>
    backgroundStage(geo.coloredLines, config.background, config.post.lineOpacity, target),
  );

  const imageK = key(bgK, config.post, config.subSeeds.post, target);
  const image = track("image", imageK, () => postStage(background, config.post, target));

  return {
    intermediates: {
      field: geo.field,
      seedPoints: geo.seedPoints,
      lines: geo.lines,
      maskedLines: geo.maskedLines,
      coloredLines: geo.coloredLines,
      background,
      image,
    },
    report,
  };
}
