import type { Config } from "../pipeline/schemas";

/** A saved Config (including its Seed) — the shape every backend stores. */
export interface Snapshot {
  name: string;
  createdAt: string;
  config: Config;
}

/**
 * Snapshot storage seam. Views consume this through `snapshots/api.ts`
 * and stay ignorant of which backend is active (dev: server; prod: localStorage).
 */
export interface SnapshotBackend {
  list(): Promise<string[]>;
  get(name: string): Promise<Snapshot>;
  save(config: Config): Promise<string>;
}
