import { nextTick } from "vue";
import type { Config } from "../pipeline/schemas";
import { setSeed, state } from "../state/store";
import { saveSnapshot } from "./api";

/** How to save: overwrite the loaded Snapshot in place (mints when none is loaded), or mint a fresh one. */
export type SaveMode = "overwrite" | "new";

/** Choreography deps — injectable so the ordering is unit-testable without a DOM. */
export interface SaveDeps {
  /** Persists the Config; returns the name saved under (minted when unnamed). */
  save?: (config: Config, name?: string) => Promise<string>;
  /** Points the URL at the stored artwork (`#/view/<name>`, `?c=` stripped). */
  rewriteUrl: (name: string) => void;
  /** Shows the saved-as hint. Called after config watchers flush, so it sticks. */
  setSavedAs: (name: string) => void;
}

/**
 * The whole save choreography behind one call: hand it the Config (+ mode),
 * get back the name it was saved under. Minting (via `save`), the seed sync
 * (a Snapshot's name IS its Seed), `state.snapshotName`, the saved-as hint
 * and the URL rewrite happen here in the one order that survives the trap:
 * setSeed retriggers config watchers (views clear their hint there), so the
 * hint is only set after the flush, never before it.
 */
export async function save(config: Config, mode: SaveMode, deps: SaveDeps): Promise<string> {
  // deep copy: the backend saves a point-in-time snapshot of the reactive Config
  const name = await (deps.save ?? saveSnapshot)(
    JSON.parse(JSON.stringify(config)),
    mode === "overwrite" ? (state.snapshotName ?? undefined) : undefined,
  );
  // the Snapshot's name is its seed — track any sanitizing the backend did
  setSeed(name);
  state.snapshotName = name;
  // setSeed retriggers config watchers (which clear the hint) — flush first
  await nextTick();
  deps.setSavedAs(name);
  deps.rewriteUrl(name);
  return name;
}
