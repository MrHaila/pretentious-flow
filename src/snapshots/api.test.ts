import { afterEach, describe, expect, it, vi } from "vitest";
import type { Config } from "../pipeline/schemas";
import type { Snapshot, SnapshotBackend } from "./backend";
import { SnapshotNotFoundError } from "./backend";
import { createSnapshotApi } from "./api";
import { createLocalBackend, STORAGE_KEY } from "./local";

function config(seed = "test-seed"): Config {
  return { seed } as unknown as Config;
}

function snapshot(name: string, overrides: Record<string, unknown> = {}): Snapshot {
  return {
    name,
    createdAt: "2026-01-01T00:00:00.000Z",
    config: { ...config(name), ...overrides } as unknown as Config,
  };
}

type FakeBackend = SnapshotBackend & { savedNames: () => { config: Config; name?: string }[] };

/** Minimal backend double: a fixed list, or programmable failures. */
function fakeBackend(snapshots: Snapshot[], failWith?: (name: string) => Error): FakeBackend {
  const saved: { config: Config; name?: string }[] = [];
  return {
    async list() {
      return snapshots.map((s) => s.name);
    },
    async get(name) {
      if (failWith) throw failWith(name);
      const found = snapshots.find((s) => s.name === name);
      if (!found) throw new SnapshotNotFoundError(name);
      return found;
    },
    async save(config: Config, name?: string) {
      saved.push({ config, name });
      return name ?? "minted";
    },
    savedNames: () => saved,
  };
}

afterEach(() => vi.restoreAllMocks());

describe("snapshot api seam", () => {
  it("merges bundled defaults with the backend list — backend wins name ties", async () => {
    const api = createSnapshotApi(fakeBackend([snapshot("translucent-tremolo"), snapshot("mine")]));
    expect(await api.listSnapshots()).toEqual([
      "apocryphal-clepsydra",
      "auroral-impromptu",
      "filamentary-accretion",
      "glimmering-ouroboros",
      "supreme-enjambment",
      "translucent-tremolo",
      "mine",
    ]);
  });

  it("get falls back to the bundled defaults when the backend lacks a name", async () => {
    const api = createSnapshotApi(fakeBackend([snapshot("mine")]));
    const snap = await api.getSnapshot("translucent-tremolo");
    expect(snap.name).toBe("translucent-tremolo");
    expect(snap.config.seed).toBe("translucent-tremolo");
  });

  it("backend failures other than not-found surface — no default masking", async () => {
    const api = createSnapshotApi(fakeBackend([], () => new Error("get snapshot failed: 500")));
    await expect(api.getSnapshot("translucent-tremolo")).rejects.toThrow("500");
  });

  it("getSnapshot upgrades legacy configs at the seam", async () => {
    const legacy = snapshot("legacy", {
      rasterize: { scale: 2 },
      coloring: { hueBase: 10, hueRange: 20, mapScale: 1, saturation: 50, lightness: 40 },
    });
    const api = createSnapshotApi(fakeBackend([legacy]));
    const upgraded = (await api.getSnapshot("legacy")).config as unknown as Record<string, unknown>;
    expect("rasterize" in upgraded).toBe(false);
    expect((upgraded.coloring as Record<string, unknown>).turnSharpness).toBe(5);
  });

  it("prod minting re-rolls past reserved default names", async () => {
    const storage = new Map<string, string>();
    const stub: Storage = {
      get length() {
        return storage.size;
      },
      clear: () => storage.clear(),
      getItem: (k) => storage.get(k) ?? null,
      key: (i) => [...storage.keys()][i] ?? null,
      removeItem: (k) => void storage.delete(k),
      setItem: (k, v) => void storage.set(k, v),
    };
    const api = createSnapshotApi(
      createLocalBackend(stub, { isReserved: (name) => name === "luminous-light" }),
    );
    // Math.random()=0 pins every roll to ADJECTIVES[0]-NOUNS[0] = "luminous-light"
    vi.spyOn(Math, "random").mockReturnValue(0);
    const minted = await api.saveSnapshot(config());
    expect(minted).not.toBe("luminous-light");
    const stored = JSON.parse(storage.get(STORAGE_KEY) ?? "[]") as Snapshot[];
    expect(stored.map((s) => s.name)).toEqual([minted]);
  });

  it("saveSnapshot passes the overwrite name straight through to the backend", async () => {
    const backend = fakeBackend([snapshot("mine")]);
    const api = createSnapshotApi(backend);
    await api.saveSnapshot(config(), "mine");
    expect(backend.savedNames()).toEqual([{ config: config(), name: "mine" }]);
    await api.saveSnapshot(config());
    expect(backend.savedNames().at(-1)).toEqual({ config: config(), name: undefined });
  });
});
