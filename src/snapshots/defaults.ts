import type { Snapshot } from "./backend";

/**
 * Bundled default Gallery content: every JSON file in `./defaults/` ships with
 * the app (glob-imported, so curation is just adding/removing files here).
 * Curation workflow: swap JSON files in src/snapshots/defaults/ — no code edits.
 */
const modules = import.meta.glob("./defaults/*.json", { eager: true, import: "default" }) as Record<
  string,
  Snapshot
>;

/** Defaults sorted by name for a stable Gallery; a file's basename is its name. */
export const defaultSnapshots: Snapshot[] = Object.entries(modules)
  .map(([path, snapshot]) => ({ ...snapshot, name: path.slice(path.lastIndexOf("/") + 1, -5) }))
  .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

const defaultsByName = new Map(defaultSnapshots.map((s) => [s.name, s]));

/** Default lookup used as the last resort of Snapshot name resolution. */
export function getDefaultSnapshot(name: string): Snapshot | undefined {
  return defaultsByName.get(name);
}

/**
 * Union of default and backend Snapshot names, deduped by name —
 * backend items win ties (defaults lose).
 */
export function mergeSnapshotNames(defaults: string[], backend: string[]): string[] {
  const backendSet = new Set(backend);
  return [...defaults.filter((name) => !backendSet.has(name)), ...backend];
}
