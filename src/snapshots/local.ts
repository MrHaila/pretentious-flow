import { randomName } from "../lib/names";
import type { Config } from "../pipeline/schemas";
import type { Snapshot, SnapshotBackend } from "./backend";
import { SnapshotNotFoundError } from "./backend";

/** Single versioned localStorage key holding the Snapshot array. */
export const STORAGE_KEY = "pf:snapshots:v1";

export interface LocalBackendOptions {
  /**
   * Names reserved beyond storage (the bundled defaults) — mints must
   * re-roll past them so a save never shadows a curated Snapshot.
   */
  isReserved?: (name: string) => boolean;
}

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
export function createLocalBackend(
  storage: Storage,
  options: LocalBackendOptions = {},
): SnapshotBackend {
  const isReserved = options.isReserved ?? (() => false);
  return {
    async list() {
      return readSnapshots(storage).map((s) => s.name);
    },
    async get(name) {
      const snapshot = readSnapshots(storage).find((s) => s.name === name);
      if (!snapshot) throw new SnapshotNotFoundError(name);
      return snapshot;
    },
    async save(config: Config, name?: string) {
      const snapshots = readSnapshots(storage);
      if (name === undefined) {
        const stored = new Set(snapshots.map((s) => s.name));
        const taken = (candidate: string): boolean =>
          stored.has(candidate) || isReserved(candidate);
        name = mintName(taken);
        snapshots.push({
          name,
          createdAt: new Date().toISOString(),
          config: { ...config, seed: name },
        });
      } else {
        // overwrite in place: name == seed stays, createdAt keeps the mint time
        const existing = snapshots.find((s) => s.name === name);
        const updated = {
          name,
          createdAt: existing?.createdAt ?? new Date().toISOString(),
          config: { ...config, seed: name },
        };
        if (existing) snapshots.splice(snapshots.indexOf(existing), 1, updated);
        else snapshots.push(updated);
      }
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
