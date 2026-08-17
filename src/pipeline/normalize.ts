import { sliceDefaults } from "../config/declarations";
import type { Config } from "./schemas";

/** Coloring glow knobs added after the first snapshots — backfilled from the
 * declared defaults (their identity as late additions is migration knowledge;
 * their values come from the one source). */
const GLOW_KEYS = ["widthBoost", "turnBoost", "turnSharpness"] as const;

/**
 * Upgrade a legacy snapshot Config in place:
 * - pre-Background pipeline: `rasterize` dropped, `post.background` color
 *   dropped in favour of the Background Stage.
 * - `post.lineOpacity` (retired knob — lines now always composite at full
 *   opacity) stripped wherever found.
 * - missing Coloring glow knobs filled with their defaults.
 * - missing `subSeeds.lines` backfilled from `flow` (pre-lines-era look kept).
 */
export function normalizeConfig(raw: Record<string, unknown>): Config {
  const config = { ...raw } as Record<string, unknown>;
  if ("rasterize" in config) {
    const post = config.post as Record<string, unknown> | undefined;
    const { background: _oldColor, ...postRest } = post ?? {};
    void _oldColor;
    config.post = postRest;
    delete config.rasterize;
  }
  if (!config.background) config.background = { ...sliceDefaults.background };
  // pre-lines-era configs: the lines stages derived from the flow stream —
  // backfill from it so saved art renders bit-identical
  const subSeeds = config.subSeeds as Record<string, unknown> | undefined;
  if (subSeeds && !("lines" in subSeeds)) {
    config.subSeeds = { ...subSeeds, lines: subSeeds.flow };
  }
  const post = config.post as Record<string, unknown> | undefined;
  if (post && "lineOpacity" in post) {
    const { lineOpacity: _retired, ...postRest } = post;
    void _retired;
    config.post = postRest;
  }
  const coloring = config.coloring as Record<string, unknown> | undefined;
  if (coloring) {
    const next = { ...coloring };
    for (const key of GLOW_KEYS) {
      if (!(key in next)) next[key] = sliceDefaults.coloring[key];
    }
    config.coloring = next;
  }
  return config as unknown as Config;
}
