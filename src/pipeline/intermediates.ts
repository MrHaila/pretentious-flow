import type { FieldGrid } from "./field-grid";
import type { Line, Pt } from "../lib/types";

export type StageName =
  | "field"
  | "seedPoints"
  | "lines"
  | "maskedLines"
  | "coloredLines"
  | "post"
  | "dither"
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
  /** Dither output; null when the stage is off. */
  dither: ImageBitmap | null;
  /** Final composite — same pixels as the image. */
  background: ImageBitmap;
  image: ImageBitmap;
}

/** Which Stages were recomputed in a run (downstream-only reruns). */
export interface RunReport {
  recomputed: StageName[];
  reused: StageName[];
}
