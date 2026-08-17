import type { Config } from "../pipeline/schemas";
import type { SnapshotBackend } from "./backend";
import { SnapshotNotFoundError } from "./backend";

const jsonHeaders = { "content-type": "application/json" };

/**
 * Dev-server Snapshot backend: the `/api/snapshots` middleware in
 * vite-plugin-snapshots.ts (names on GET, mint on POST).
 */
export const serverBackend: SnapshotBackend = {
  async list() {
    const res = await fetch("/api/snapshots");
    if (!res.ok) throw new Error(`list snapshots failed: ${res.status}`);
    return res.json() as Promise<string[]>;
  },
  async get(name) {
    const res = await fetch(`/api/snapshots/${encodeURIComponent(name)}`);
    if (res.status === 404) throw new SnapshotNotFoundError(name);
    if (!res.ok) throw new Error(`get snapshot failed: ${res.status}`);
    // legacy normalization happens at the api seam, not here
    return res.json();
  },
  async save(config: Config, name?: string) {
    const res = await fetch("/api/snapshots", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ config, name }),
    });
    if (!res.ok) throw new Error(`save snapshot failed: ${res.status}`);
    const body = (await res.json()) as { name: string };
    return body.name;
  },
};
