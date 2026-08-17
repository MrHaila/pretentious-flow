import type { Config } from "../pipeline/schemas";

/** A saved Config (including its Seed) — the shape every backend stores. */
export interface Snapshot {
  name: string;
  createdAt: string;
  config: Config;
}

/** Thrown by backends when a name simply isn't there — distinct from failures. */
export class SnapshotNotFoundError extends Error {
  constructor(name: string) {
    super(`snapshot not found: ${name}`);
  }
}

/**
 * Snapshot storage seam. Views consume this through `snapshots/api.ts`
 * and stay ignorant of which backend is active (dev: server; prod: localStorage).
 */
export interface SnapshotBackend {
  list(): Promise<string[]>;
  get(name: string): Promise<Snapshot>;
  /**
   * Save: no name → mint a fresh one; with a name → overwrite that Snapshot
   * in place (upserting if the backend doesn't hold it, e.g. a bundled default).
   */
  save(config: Config, name?: string): Promise<string>;
}
