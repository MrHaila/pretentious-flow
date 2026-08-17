import { normalizeConfig } from "../pipeline/normalize";
import type { Config } from "../pipeline/schemas";
import type { Snapshot, SnapshotBackend } from "./backend";
import { SnapshotNotFoundError } from "./backend";
import { defaultSnapshots, getDefaultSnapshot, mergeSnapshotNames } from "./defaults";
import { createLocalBackend } from "./local";
import { serverBackend } from "./server";

export type { Snapshot } from "./backend";

/** Names every minted Snapshot must re-roll past: the bundled defaults. */
const reservedNames = new Set(defaultSnapshots.map((s) => s.name));

const prodBackend = createLocalBackend(globalThis.localStorage, {
  isReserved: (name) => reservedNames.has(name),
});

/**
 * Build-time backend switch: dev builds talk to the dev-server middleware,
 * prod builds persist to localStorage — a prod bundle never references
 * `/api/snapshots` (the dead branch is tree-shaken away on the `true` literal).
 */
const backend: SnapshotBackend = import.meta.env.PROD ? prodBackend : serverBackend;

export interface SnapshotApi {
  listSnapshots(): Promise<string[]>;
  getSnapshot(name: string): Promise<Snapshot>;
  saveSnapshot(config: Config, name?: string): Promise<string>;
}

/**
 * The snapshot-API seam views consume: bundled defaults merged over the
 * active backend, backend-agnostic, with legacy upgrade on read.
 */
export function createSnapshotApi(active: SnapshotBackend): SnapshotApi {
  return {
    async listSnapshots() {
      return mergeSnapshotNames(
        defaultSnapshots.map((s) => s.name),
        await active.list(),
      );
    },
    async getSnapshot(name) {
      let raw: Snapshot | undefined;
      try {
        raw = await active.get(name);
      } catch (e) {
        // only a missing Snapshot falls back to the bundled defaults —
        // real backend failures surface, never silently masked
        if (!(e instanceof SnapshotNotFoundError)) throw e;
        raw = getDefaultSnapshot(name);
      }
      if (!raw) throw new SnapshotNotFoundError(name);
      // legacy snapshots predate later Stages — upgrade on read
      return { ...raw, config: normalizeConfig(raw.config as unknown as Record<string, unknown>) };
    },
    saveSnapshot(config: Config, name?: string) {
      return active.save(config, name);
    },
  };
}

const api = createSnapshotApi(backend);

export function listSnapshots(): Promise<string[]> {
  return api.listSnapshots();
}

export function getSnapshot(name: string): Promise<Snapshot> {
  return api.getSnapshot(name);
}

export function saveSnapshot(config: Config, name?: string): Promise<string> {
  return api.saveSnapshot(config, name);
}
