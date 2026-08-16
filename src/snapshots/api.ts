import { normalizeConfig } from "../pipeline/normalize";
import type { Config } from "../pipeline/schemas";
import type { Snapshot } from "./backend";
import { defaultSnapshots, getDefaultSnapshot, mergeSnapshotNames } from "./defaults";
import { localBackend } from "./local";
import { serverBackend } from "./server";

export type { Snapshot } from "./backend";

/**
 * Build-time backend switch: dev builds talk to the dev-server middleware,
 * prod builds persist to localStorage — a prod bundle never references
 * `/api/snapshots` (the dead branch is tree-shaken away on the `true` literal).
 */
const backend = import.meta.env.PROD ? localBackend : serverBackend;

/** The Gallery's universe of names: bundled defaults + the active backend, deduped. */
export async function listSnapshots(): Promise<string[]> {
  return mergeSnapshotNames(
    defaultSnapshots.map((s) => s.name),
    await backend.list(),
  );
}

/** Name lookup: active backend first, bundled defaults as fallback. */
export async function getSnapshot(name: string): Promise<Snapshot> {
  let raw: Snapshot | undefined;
  try {
    raw = await backend.get(name);
  } catch {
    raw = getDefaultSnapshot(name);
  }
  if (!raw) throw new Error(`snapshot not found: ${name}`);
  // legacy snapshots predate later Stages — upgrade on read
  return { ...raw, config: normalizeConfig(raw.config as unknown as Record<string, unknown>) };
}

export function saveSnapshot(config: Config): Promise<string> {
  return backend.save(config);
}
