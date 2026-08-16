import { deriveRng } from "../lib/rng";
import type { Line, Pt } from "../lib/types";
import { coloringStage } from "./stages/coloring";
import { flowFieldStage } from "./stages/flow-field";
import { maskStage } from "./stages/mask";
import { pathTracingStage } from "./stages/path-tracing";
import { reflowStage } from "./stages/reflow";
import { seedPointsStage } from "./stages/seed-points";
import type { Config } from "./schemas";
import type { RunReport, StageName } from "./intermediates";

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
  reflowedLines: Line[];
  coloredLines: Line[];
  /** Cache key of the final geometry stage — chains into pixel-stage keys. */
  geoKey: StageKey;
  report: RunReport;
}

/**
 * Runs Stages 1–5 (everything before pixels). Pure, cache-aware. The pixel
 * Stages (Background, Post) run on the GPU inside the render worker.
 */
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

  const linesK = key(fieldK, seedPointsK, config.pathTracing);
  const lines = track("lines", linesK, () =>
    pathTracingStage(field, seedPoints, config.pathTracing, deriveRng(subSeeds.flow, "trace")),
  );

  const maskedK = key(linesK, config.mask);
  const maskedLines = track("maskedLines", maskedK, () =>
    maskStage(lines, config.mask, deriveRng(subSeeds.flow, "mask")),
  );

  const reflowedK = key(maskedK, config.reflow);
  const reflowedLines = track("reflowedLines", reflowedK, () =>
    reflowStage(field, maskedLines, config.reflow),
  );

  const coloredK = key(reflowedK, subSeeds.color, config.coloring);
  const coloredLines = track("coloredLines", coloredK, () =>
    coloringStage(reflowedLines, config.coloring, deriveRng(subSeeds.color, "color")),
  );

  return {
    field,
    seedPoints,
    lines,
    maskedLines,
    reflowedLines,
    coloredLines,
    geoKey: coloredK,
    report,
  };
}
