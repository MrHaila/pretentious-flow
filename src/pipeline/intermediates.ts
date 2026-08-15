import type { Line } from "../lib/types";

export type StageName =
  | "field"
  | "seedPoints"
  | "lines"
  | "maskedLines"
  | "coloredLines"
  | "background"
  | "image";

/** Named, inspectable outputs of every Stage in a Pipeline run. */
export interface Intermediates {
  field: (x: number, y: number) => number;
  seedPoints: { x: number; y: number }[];
  lines: Line[];
  maskedLines: Line[];
  coloredLines: Line[];
  background: HTMLCanvasElement;
  image: HTMLCanvasElement;
}

/** Which Stages were recomputed in a run (downstream-only reruns). */
export interface RunReport {
  recomputed: StageName[];
  reused: StageName[];
}
