import { normalizeConfig } from "../pipeline/normalize";
import type { Config } from "../pipeline/schemas";
import type { Snapshot } from "./backend";
import { localBackend } from "./local";
import { serverBackend } from "./server";

export type { Snapshot } from "./backend";

/**
 * Build-time backend switch: dev builds talk to the dev-server middleware,
 * prod builds persist to localStorage — a prod bundle never references
 * `/api/snapshots` (the dead branch is tree-shaken away on the `true` literal).
 */
const backend = import.meta.env.PROD ? localBackend : serverBackend;

export async function listSnapshots(): Promise<string[]> {
  return backend.list();
}

export async function getSnapshot(name: string): Promise<Snapshot> {
  const raw = await backend.get(name);
  // legacy snapshots predate later Stages — upgrade on read
  return { ...raw, config: normalizeConfig(raw.config as unknown as Record<string, unknown>) };
}

export function saveSnapshot(config: Config): Promise<string> {
  return backend.save(config);
}
