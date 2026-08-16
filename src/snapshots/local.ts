import { randomName } from "../lib/names";
import type { Config } from "../pipeline/schemas";
import type { Snapshot, SnapshotBackend } from "./backend";

/** Single versioned localStorage key holding the Snapshot array. */
export const STORAGE_KEY = "pf:snapshots:v1";

/** Roll a fresh two-word name; identical mints reroll, pathological collisions suffix. */
function mintName(taken: (name: string) => boolean): string {
  let base = randomName();
  for (let i = 0; i < 8 && taken(base); i++) base = randomName();
  let name = base;
  for (let i = 2; taken(name); i++) name = `${base}-${i}`;
  return name;
}

/** Corrupt or non-array stored values read as an empty list — never a crash. */
function readSnapshots(storage: Storage): Snapshot[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as Snapshot[]) : [];
  } catch {
    return [];
  }
}

function writeSnapshots(storage: Storage, snapshots: Snapshot[]): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(snapshots));
}

/**
 * localStorage Snapshot backend (prod builds): the same list/get/save seam
 * the dev server serves, persisted per-browser under one versioned key.
 */
export function createLocalBackend(storage: Storage): SnapshotBackend {
  return {
    async list() {
      return readSnapshots(storage).map((s) => s.name);
    },
    async get(name) {
      const snapshot = readSnapshots(storage).find((s) => s.name === name);
      if (!snapshot) throw new Error(`snapshot not found: ${name}`);
      return snapshot;
    },
    async save(config: Config) {
      const snapshots = readSnapshots(storage);
      const stored = new Set(snapshots.map((s) => s.name));
      const name = mintName((candidate) => stored.has(candidate));
      // name == seed: the minted name is the stored seed
      snapshots.push({
        name,
        createdAt: new Date().toISOString(),
        config: { ...config, seed: name },
      });
      try {
        writeSnapshots(storage, snapshots);
      } catch (e) {
        // quota/full storage — surface as an error, keep the app alive
        throw new Error(`could not save snapshot to browser storage: ${String(e)}`);
      }
      return name;
    },
  };
}

/** App-wide localStorage backend. */
export const localBackend: SnapshotBackend = createLocalBackend(globalThis.localStorage);
