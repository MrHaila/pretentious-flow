import type { FieldGrid } from "../field-grid";
import type { Line, Pt } from "../../lib/types";
import type { Config, Dims } from "../schemas";
import type { GeometryPane } from "../registry";

/** Wire protocol between the render worker and the main-thread client. */

export type RenderOutput = "post" | "image";

export interface RenderStats {
  instances: number;
  cpuMs: number;
  submitMs: number;
  gpuMs: number;
}

/** Geometry intermediates, structured-cloneable so they can cross the worker boundary. */
export interface GeometryPayload {
  field: FieldGrid;
  seedPoints: Pt[];
  lines: Line[];
  maskedLines: Line[];
  coloredLines: Line[];
}

// Compile-time tie to the registry: the payload's fields are exactly the
// geometry Stages' panes, both ways — a new geometry Stage without a payload
// field (or a stale field) fails the build, not the first frame.
type Never<T extends never> = T;
export type _PayloadCoversEveryGeometryPane = Never<Exclude<GeometryPane, keyof GeometryPayload>>;
export type _PayloadHasOnlyGeometryPanes = Never<Exclude<keyof GeometryPayload, GeometryPane>>;

export interface WarmupMsg {
  type: "warmup";
}

export interface RenderMsg {
  type: "render";
  version: number;
  config: Config;
  dims: Dims;
  outputs: RenderOutput[];
  /** Include geometry intermediates in the frame (editor open, full render). */
  geo: boolean;
  /** Echoed on the frame so concurrent requesters can claim their output. */
  tag?: string;
}

export interface ExportMsg {
  type: "export";
  version: number;
  config: Config;
}

export interface StatsMsg {
  type: "stats";
}

export type WorkerRequest = WarmupMsg | RenderMsg | ExportMsg | StatsMsg;

export interface ReadyMsg {
  type: "ready";
}

export interface FrameMsg {
  type: "frame";
  version: number;
  dims: Dims;
  /** Requester tag, echoed from the render request. */
  tag?: string;
  image: ImageBitmap;
  post: ImageBitmap | null;
  stats: RenderStats;
  geo: GeometryPayload | null;
}

export interface ExportedMsg {
  type: "exported";
  version: number;
  blob: Blob;
  stats: RenderStats & { readMs: number; encodeMs: number; bytes: number };
}

export interface StatsReplyMsg {
  type: "stats-reply";
  /** Total onSubmittedWorkDone resolutions — the run-once assertion reads this. */
  submits: number;
}

export interface DeviceLostMsg {
  type: "device-lost";
  reason: string;
}

export interface ErrorMsg {
  type: "error";
  error: string;
}

export type WorkerResponse =
  | ReadyMsg
  | FrameMsg
  | ExportedMsg
  | StatsReplyMsg
  | DeviceLostMsg
  | ErrorMsg;
