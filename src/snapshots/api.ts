import type { Config } from "../pipeline/schemas";

/** A saved Config (including its Seed), stored as JSON on disk. */
export interface Snapshot {
  name: string;
  createdAt: string;
  config: Config;
}

const jsonHeaders = { "content-type": "application/json" };

export async function listSnapshots(): Promise<string[]> {
  const res = await fetch("/api/snapshots");
  if (!res.ok) throw new Error(`list snapshots failed: ${res.status}`);
  return res.json() as Promise<string[]>;
}

export async function getSnapshot(name: string): Promise<Snapshot> {
  const res = await fetch(`/api/snapshots/${encodeURIComponent(name)}`);
  if (!res.ok) throw new Error(`get snapshot failed: ${res.status}`);
  return res.json() as Promise<Snapshot>;
}

export async function saveSnapshot(config: Config): Promise<string> {
  const res = await fetch("/api/snapshots", {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ config }),
  });
  if (!res.ok) throw new Error(`save snapshot failed: ${res.status}`);
  const body = (await res.json()) as { name: string };
  return body.name;
}
