import type { FieldGrid } from "./field-grid";
import type { Line, Pt } from "../lib/types";

export type StageName =
  | "field"
  | "seedPoints"
  | "lines"
  | "maskedLines"
  | "reflowedLines"
  | "coloredLines"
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
  reflowedLines: Line[];
  coloredLines: Line[];
  background: ImageBitmap;
  image: ImageBitmap;
}

/** Which Stages were recomputed in a run (downstream-only reruns). */
export interface RunReport {
  recomputed: StageName[];
  reused: StageName[];
}
