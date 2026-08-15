import type { Config } from "../pipeline/schemas";

/** Hot-reloadable slices: every Config module's export ("seed" included). */
export type ConfigSlice = Exclude<keyof Config, "subSeeds">;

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

interface HotContext {
  accept(cb: (mod: unknown) => void): void;
}

/**
 * One-line self-accept for a config module: on HMR, push the new slice value
 * into the live Config. `pick` reads the slice off the fresh module namespace.
 */
export function acceptSlice<T>(
  hot: HotContext | undefined,
  slice: ConfigSlice,
  pick: (mod: Record<string, unknown>) => T,
): void {
  if (!hot) return;
  hot.accept((mod) => {
    const value = pick(mod as Record<string, unknown>);
    if (value !== undefined) emitConfigSliceChanged({ slice, value });
  });
}
