import { afterEach, describe, expect, it, vi } from "vitest";
import { createLocalBackend, STORAGE_KEY } from "./local";
import type { Config } from "../pipeline/schemas";

/** Map-backed localStorage stand-in with an injectable quota failure. */
function memoryStorage(): Storage & { quota: boolean } {
  const map = new Map<string, string>();
  return {
    quota: false,
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem(k, v) {
      if (this.quota) throw new DOMException("quota exceeded", "QuotaExceededError");
      map.set(k, v);
    },
  };
}

function config(seed = "test-seed"): Config {
  return JSON.parse(`{
    "seed": "${seed}",
    "subSeeds": { "flow": "", "color": "", "post": "" },
    "flowField": { "noise": "value", "scale": 3, "bend": 1, "octaves": 2, "persistence": 0.5, "angleOffsetDeg": 0 },
    "seedPoints": { "count": 100 },
    "pathTracing": { "maxWidth": 12 },
    "mask": { "shape": "oval", "size": 0.45, "aspect": 1.15, "falloff": "smoothstep", "softness": 0.5, "endVariance": 0.35, "originCull": 0.97 },
    "coloring": { "hueBase": 200, "hueRange": 60, "mapScale": 2, "saturation": 70, "lightness": 55, "widthBoost": 0, "turnBoost": 0, "turnSharpness": 5 },
    "background": { "hue": 230, "lightness": 5.5 },
    "post": { "bloomIntensity": 0.5, "bloomRadius": 8, "bloomThreshold": 0.6, "toneContrast": 1, "tonePivot": 0.5 }
  }`) as Config;
}

/** Force randomName() to mint the same word pair every roll. */
const pinName = (): void => {
  vi.spyOn(Math, "random").mockReturnValue(0);
};

afterEach(() => vi.restoreAllMocks());

describe("local snapshot backend", () => {
  it("save → list → get roundtrip through the snapshot-API seam", async () => {
    const backend = createLocalBackend(memoryStorage());
    const name = await backend.save(config());
    expect(name).toMatch(/^[a-z]+-[a-z]+$/);
    expect(await backend.list()).toContain(name);
    const snapshot = await backend.get(name);
    expect(snapshot.name).toBe(name);
    expect(snapshot.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    // name == seed invariant: the minted name overwrites the config's seed
    expect(snapshot.config.seed).toBe(name);
  });

  it("stores one versioned key holding the same array shape the API returns", async () => {
    const storage = memoryStorage();
    const backend = createLocalBackend(storage);
    const name = await backend.save(config());
    const raw = storage.getItem(STORAGE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as { name: string; createdAt: string; config: Config }[];
    expect(parsed).toHaveLength(1);
    expect(parsed[0].name).toBe(name);
    expect(parsed[0].config.seed).toBe(name);
  });

  it("re-rolls when the minted name collides with a stored snapshot", async () => {
    const storage = memoryStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          name: "luminous-light",
          createdAt: "2026-01-01T00:00:00Z",
          config: config("luminous-light"),
        },
      ]),
    );
    // Math.random()=0 picks ADJECTIVES[0]="luminous", NOUNS[0]="light" → collision
    pinName();
    const backend = createLocalBackend(storage);
    const first = await backend.save(config());
    expect(first).not.toBe("luminous-light");
    // both coexist under the single key
    expect((await backend.list()).sort()).toEqual(["luminous-light", first].sort());
  });

  it("falls back to numeric suffixes when every re-roll collides", async () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify([]));
    pinName(); // every mint is "luminous-light"
    const backend = createLocalBackend(storage);
    await backend.save(config());
    const second = await backend.save(config());
    expect(second).toBe("luminous-light-2");
  });

  it("re-rolls a mint past reserved names — never shadows a bundled default", async () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify([]));
    pinName(); // every mint is "luminous-light", which is reserved
    const backend = createLocalBackend(storage, {
      isReserved: (name) => name === "luminous-light",
    });
    const name = await backend.save(config());
    expect(name).not.toBe("luminous-light");
    expect(name).toBe("luminous-light-2");
    expect(await backend.list()).toEqual([name]);
  });

  it("treats an unparseable stored value as an empty list, never a crash", async () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, "{corrupt json");
    const backend = createLocalBackend(storage);
    expect(await backend.list()).toEqual([]);
    const name = await backend.save(config()); // save recovers the store
    expect(await backend.list()).toEqual([name]);
  });

  it("treats a non-array stored value as an empty list", async () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ name: "not-a-list" }));
    const backend = createLocalBackend(storage);
    expect(await backend.list()).toEqual([]);
  });

  it("surfaces quota errors from save instead of crashing", async () => {
    const storage = memoryStorage();
    const backend = createLocalBackend(storage);
    await backend.save(config());
    storage.quota = true;
    await expect(backend.save(config())).rejects.toThrow(/storage/i);
    // the pre-quota snapshot is still intact and listable
    expect(await backend.list()).toHaveLength(1);
  });

  it("rejects get for an unknown name", async () => {
    const backend = createLocalBackend(memoryStorage());
    await expect(backend.get("nope")).rejects.toThrow();
  });

  it("save with a name overwrites that snapshot in place", async () => {
    const storage = memoryStorage();
    const backend = createLocalBackend(storage);
    const first = await backend.save(config());
    const second = await backend.save(config());
    const edited = config("edited-seed");
    const name = await backend.save(edited, first);
    expect(name).toBe(first);
    // no new entry: one overwrite, one untouched mint
    expect(await backend.list()).toEqual([first, second]);
    const snapshot = await backend.get(first);
    expect(snapshot.config.seed).toBe(first); // name == seed forced
    expect((snapshot.config as { mask: { size: number } }).mask.size).toBe(
      (edited as { mask: { size: number } }).mask.size,
    );
  });

  it("overwrite keeps the original mint time as createdAt", async () => {
    const storage = memoryStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          name: "luminous-light",
          createdAt: "2026-01-01T00:00:00Z",
          config: config("luminous-light"),
        },
      ]),
    );
    const backend = createLocalBackend(storage);
    await backend.save(config("new-seed"), "luminous-light");
    const snapshot = await backend.get("luminous-light");
    expect(snapshot.createdAt).toBe("2026-01-01T00:00:00Z");
    expect(snapshot.config.seed).toBe("luminous-light");
    expect(await backend.list()).toEqual(["luminous-light"]); // still one entry
  });

  it("save with an unheld name inserts it — bundled-default shadowing", async () => {
    const backend = createLocalBackend(memoryStorage());
    await backend.save(config(), "curated-default");
    expect(await backend.list()).toEqual(["curated-default"]);
    expect((await backend.get("curated-default")).config.seed).toBe("curated-default");
  });
});
