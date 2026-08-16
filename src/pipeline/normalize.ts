import { DEFAULT_ATTRACTOR, type ReflowAttractor } from "./schemas";
import type { Config } from "./schemas";

const DEFAULT_BACKGROUND = { hue: 230, lightness: 5.5 };
/** Coloring glow knobs added after the first snapshots; 0/0 = off, gain 5. */
const COLORING_DEFAULTS = { widthBoost: 0, turnBoost: 0, turnSharpness: 5 };
/** Re-flow stage added after the first snapshots; demo default (one center attractor). */
const DEFAULT_REFLOW = {
  attractors: [{ ...DEFAULT_ATTRACTOR }] satisfies ReflowAttractor[],
};

/**
 * Upgrade a legacy snapshot Config in place:
 * - pre-Background pipeline: `rasterize` dropped, `post.background` color
 *   dropped in favour of the Background Stage.
 * - `post.lineOpacity` (retired knob — lines now always composite at full
 *   opacity) stripped wherever found.
 * - missing Coloring glow knobs filled with their defaults.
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
  if (!config.background) config.background = { ...DEFAULT_BACKGROUND };
  if (!config.reflow) config.reflow = structuredClone(DEFAULT_REFLOW);
  const post = config.post as Record<string, unknown> | undefined;
  if (post && "lineOpacity" in post) {
    const { lineOpacity: _retired, ...postRest } = post;
    void _retired;
    config.post = postRest;
  }
  const coloring = config.coloring as Record<string, unknown> | undefined;
  if (coloring) {
    const next = { ...coloring };
    for (const [key, value] of Object.entries(COLORING_DEFAULTS)) {
      if (!(key in next)) next[key] = value;
    }
    config.coloring = next;
  }
  return config as unknown as Config;
}
