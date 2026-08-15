import type { Config } from "../pipeline/schemas";

export type ConfigSlice = Exclude<keyof Config, "seed" | "subSeeds">;

export interface SliceUpdate {
  slice: ConfigSlice;
  value: unknown;
}

export type ConfigListener = (update: SliceUpdate) => void;

const listeners = new Set<ConfigListener>();

/** Hot-reload seam: config modules call this on HMR to push new slice values. */
export function onConfigSliceChanged(listener: ConfigListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitConfigSliceChanged(update: SliceUpdate): void {
  for (const listener of listeners) listener(update);
}
