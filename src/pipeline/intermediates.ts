import { sampleFieldGrid, type FieldGrid } from "./field-grid";
import type { Line, Pt } from "../lib/types";
import { geometryPanes, type GeometryPane } from "./registry";
import type { GeometryRun } from "./run";
import type { FrameMsg, GeometryPayload } from "./gpu/protocol";

export type StageName =
  | "field"
  | "seedPoints"
  | "lines"
  | "maskedLines"
  | "coloredLines"
  | "post"
  | "background"
  | "image";

/**
 * Named, inspectable outputs of every Stage in a Pipeline run, as seen on the
 * main thread: geometry travels structured-cloned from the render worker
 * (the field as a sampled grid — closures cannot cross the boundary), and the
 * pixel Stages arrive as transferred ImageBitmaps.
 */
export interface Intermediates {
  field: FieldGrid;
  seedPoints: Pt[];
  lines: Line[];
  maskedLines: Line[];
  coloredLines: Line[];
  /** Post FX output: transparent-backed, premultiplied ink. */
  post: ImageBitmap | null;
  /** Final composite — same pixels as the image. */
  background: ImageBitmap;
  image: ImageBitmap;
}

/** Which Stages were recomputed in a run (downstream-only reruns). */
export interface RunReport {
  recomputed: StageName[];
  reused: StageName[];
}

// Compile-time: every geometry pane is a stored Intermediate — the assembly
// fns below write them all.
type Never<T extends never> = T;
export type _EveryGeometryPaneIsAnIntermediate = Never<Exclude<GeometryPane, keyof Intermediates>>;

/** Pane shapes before any geometry has crossed — a first frame may lack geo. */
const emptyGeometry: GeometryPayload = {
  field: { cols: 0, rows: 0, angles: new Float32Array(0) },
  seedPoints: [],
  lines: [],
  maskedLines: [],
  coloredLines: [],
};

/** Single-key write — a pane-typed value typechecks where a union-keyed write cannot. */
function put<K extends GeometryPane>(
  payload: GeometryPayload,
  pane: K,
  value: GeometryPayload[K],
): void {
  payload[pane] = value;
}

/**
 * Worker-side payload assembly, iterated over the registry's geometry panes:
 * each pane's GeometryRun output crosses as-is, except the Flow Field — its
 * run output is a closure, so its wire form is the sampled grid.
 */
export function geometryPayload(run: GeometryRun): GeometryPayload {
  const payload: GeometryPayload = { ...emptyGeometry };
  for (const pane of geometryPanes) {
    if (pane === "field") payload.field = sampleFieldGrid(run.field);
    else put(payload, pane, run[pane]);
  }
  return payload;
}

/**
 * Main-thread assembly: a frame's geometry and bitmaps become the next
 * Intermediates. Pane values fall back to the previous run's, then to empty
 * shapes (draft frames skip geo); the Background intermediate IS the final
 * Image — same pixels, one bitmap.
 */
export function frameIntermediates(
  frame: Pick<FrameMsg, "geo" | "post">,
  image: ImageBitmap,
  prev?: Intermediates | null,
): Intermediates {
  const geometry: GeometryPayload = { ...emptyGeometry };
  for (const pane of geometryPanes) {
    put(geometry, pane, frame.geo?.[pane] ?? prev?.[pane] ?? emptyGeometry[pane]);
  }
  return { ...geometry, post: frame.post ?? prev?.post ?? null, background: image, image };
}
