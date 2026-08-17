import { describe, expect, it } from "vitest";
import { FIELD_GRID_COLS } from "./field-grid";
import { frameIntermediates, geometryPayload } from "./intermediates";
import type { Intermediates } from "./intermediates";
import type { GeometryPayload } from "./gpu/protocol";
import { geometryPanes, stageRegistry } from "./registry";
import type { GeometryRun } from "./run";
import type { Line, Pt } from "../lib/types";

/** Identity-only stand-in — assembly stores bitmaps, it never inspects them. */
const bitmap = () => ({}) as ImageBitmap;

const seedPoints: Pt[] = [{ x: 0.25, y: 0.75 }];
const lines: Line[] = [];
const maskedLines: Line[] = [];
const coloredLines: Line[] = [];

const run: GeometryRun = {
  field: (x: number, y: number) => x + y,
  seedPoints,
  lines,
  maskedLines,
  coloredLines,
  geoKey: "k",
  report: { recomputed: [], reused: [] },
};

describe("geometryPayload", () => {
  it("carries exactly the registry's geometry panes", () => {
    const payload = geometryPayload(run);
    expect(Object.keys(payload).sort()).toEqual([...geometryPanes].sort());
    for (const stage of stageRegistry) {
      if (stage.kind === "geometry") expect(stage.pane in payload).toBe(true);
    }
  });

  it("passes each pane's run output through by identity", () => {
    const payload = geometryPayload(run);
    expect(payload.seedPoints).toBe(seedPoints);
    expect(payload.lines).toBe(lines);
    expect(payload.maskedLines).toBe(maskedLines);
    expect(payload.coloredLines).toBe(coloredLines);
  });

  it("samples the Flow Field closure into its wire grid", () => {
    const grid = geometryPayload(run).field;
    expect(grid.cols).toBe(FIELD_GRID_COLS);
    expect(grid.rows).toBe(Math.round((FIELD_GRID_COLS * 9) / 16));
    expect(grid.angles.length).toBe(grid.cols * grid.rows);
    expect(grid.angles[0]).toBeCloseTo(0.5 / grid.cols + 0.5 / grid.rows);
  });
});

describe("frameIntermediates", () => {
  const geo: GeometryPayload = {
    field: { cols: 1, rows: 1, angles: new Float32Array([1]) },
    seedPoints,
    lines,
    maskedLines,
    coloredLines,
  };

  it("the Background intermediate IS the final Image — one bitmap under both names", () => {
    const image = bitmap();
    const result = frameIntermediates({ geo, post: null }, image, null);
    expect(result.background).toBe(image);
    expect(result.image).toBe(image);
  });

  it("takes every geometry pane from the frame's payload", () => {
    const result = frameIntermediates({ geo, post: null }, bitmap(), null);
    expect(result.field).toBe(geo.field);
    expect(result.seedPoints).toBe(seedPoints);
    expect(result.lines).toBe(lines);
    expect(result.coloredLines).toBe(coloredLines);
  });

  it("stores an Intermediate for every Stage's pane plus the Image", () => {
    const result = frameIntermediates({ geo: null, post: null }, bitmap(), null);
    for (const stage of stageRegistry) {
      expect(stage.pane in result, `pane "${stage.pane}" of ${stage.slice}`).toBe(true);
    }
    expect("image" in result).toBe(true);
  });

  it("falls back pane-by-pane to the previous run, then to empty shapes", () => {
    const post = bitmap();
    const prev: Intermediates = frameIntermediates({ geo, post }, bitmap(), null);
    // draft frame: no geo, no post — the previous run's panes survive
    const next = frameIntermediates({ geo: null, post: null }, bitmap(), prev);
    expect(next.field).toBe(prev.field);
    expect(next.lines).toBe(prev.lines);
    expect(next.post).toBe(post);
    // the very first frame: empty pane shapes, never nulls
    const first = frameIntermediates({ geo: null, post: null }, bitmap(), null);
    expect(first.field).toEqual({ cols: 0, rows: 0, angles: new Float32Array(0) });
    expect(first.seedPoints).toEqual([]);
    expect(first.maskedLines).toEqual([]);
    expect(first.post).toBeNull();
  });

  it("a fresh frame's pane beats the previous run's", () => {
    const prev: Intermediates = frameIntermediates({ geo, post: null }, bitmap(), null);
    const freshLines: Line[] = [];
    const fresh: GeometryPayload = { ...geo, lines: freshLines };
    const next = frameIntermediates({ geo: fresh, post: null }, bitmap(), prev);
    expect(next.lines).toBe(freshLines);
    expect(next.lines).not.toBe(prev.lines);
    // untouched panes still fall back
    expect(next.maskedLines).toBe(prev.maskedLines);
  });
});
