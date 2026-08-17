import { afterEach, describe, expect, it } from "vitest";
import { watch } from "vue";
import type { Config } from "../pipeline/schemas";
import { loadConfig, state } from "../state/store";
import { save, type SaveDeps } from "./save";

function config(seed = "draft-seed"): Config {
  return { seed } as unknown as Config;
}

/**
 * Deps double: fake save + URL rewrite + a savedAs stand-in mirroring the
 * view's hint ref, recording what the choreography did to each.
 */
function fakeDeps(minted = "minted") {
  const saved: { config: Config; name?: string }[] = [];
  const urls: string[] = [];
  const savedAs = { value: null as string | null };
  const deps: SaveDeps = {
    async save(c, name) {
      saved.push({ config: c, name });
      return name ?? minted;
    },
    rewriteUrl: (name) => void urls.push(name),
    setSavedAs: (name) => void (savedAs.value = name),
  };
  return { deps, savedAs, saved, urls };
}

afterEach(() => loadConfig(config(), null));

describe("save choreography", () => {
  it("hands the backend a deep copy (unnamed for save-as-new) and returns the minted name", async () => {
    loadConfig(config("draft-seed"), null);
    const { deps, saved } = fakeDeps("verdant-vagary");
    const name = await save(state.config, "new", deps);
    expect(name).toBe("verdant-vagary");
    expect(saved).toEqual([{ config: config("draft-seed"), name: undefined }]);
    // a copy, never the reactive config itself
    expect(saved[0]!.config).not.toBe(state.config);
  });

  it("after save: seed, snapshotName, savedAs and the URL rewrite all carry the name", async () => {
    loadConfig(config("draft-seed"), null);
    const { deps, savedAs, urls } = fakeDeps("opaline-overture");
    const name = await save(state.config, "new", deps);
    expect(state.config.seed).toBe(name);
    expect(state.snapshotName).toBe(name);
    expect(savedAs.value).toBe(name);
    expect(urls).toEqual([name]);
  });

  it("overwrite passes the loaded Snapshot's name; without one it mints", async () => {
    loadConfig(config("old-seed"), "extant-excerpt");
    const { deps, saved } = fakeDeps();
    await save(state.config, "overwrite", deps);
    expect(saved[0]!.name).toBe("extant-excerpt");
    loadConfig(config("old-seed"), null);
    await save(state.config, "overwrite", deps);
    expect(saved[1]!.name).toBeUndefined();
  });

  it("saved-as survives the config watcher that the seed sync retriggers", async () => {
    loadConfig(config("draft-seed"), null);
    const { deps, savedAs, urls } = fakeDeps("tessellated-timbre");
    const order: string[] = [];
    // exactly the view's watcher: any config change clears the saved-as hint
    const stop = watch(
      () => state.config,
      () => {
        order.push("watcher-clear");
        savedAs.value = null;
      },
    );
    try {
      const traced: SaveDeps = {
        ...deps,
        setSavedAs: (name) => {
          order.push("saved-as");
          deps.setSavedAs(name);
        },
        rewriteUrl: (name) => {
          order.push("url");
          deps.rewriteUrl(name);
        },
      };
      const name = await save(state.config, "new", traced);
      // the trap fired, and the hint still landed after it, rewrite last
      expect(order).toEqual(["watcher-clear", "saved-as", "url"]);
      expect(savedAs.value).toBe(name);
      expect(state.config.seed).toBe(name);
      expect(urls).toEqual([name]);
    } finally {
      stop();
    }
  });

  it("a failed save touches nothing: no seed sync, no hint, no URL rewrite", async () => {
    loadConfig(config("draft-seed"), "extant-excerpt");
    const { deps, savedAs, urls } = fakeDeps();
    const failing: SaveDeps = {
      ...deps,
      save: () => Promise.reject(new Error("save snapshot failed: 500")),
    };
    await expect(save(state.config, "overwrite", failing)).rejects.toThrow("500");
    expect(state.config.seed).toBe("draft-seed");
    expect(state.snapshotName).toBe("extant-excerpt");
    expect(savedAs.value).toBeNull();
    expect(urls).toEqual([]);
  });
});
