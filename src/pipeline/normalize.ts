import type { Config } from "./schemas";

const DEFAULT_BACKGROUND = { hue: 230, lightness: 5.5 };
const DEFAULT_BOOSTS = { widthBoost: 0, turnBoost: 0 };

/**
 * Upgrade a legacy snapshot Config in place:
 * - pre-Background pipeline: `rasterize.opacity` → `post.lineOpacity`,
 *   `post.background` color dropped in favour of the Background Stage.
 * - pre-glow Coloring: missing boost knobs filled with 0 (off).
 */
export function normalizeConfig(raw: Record<string, unknown>): Config {
  const config = { ...raw } as Record<string, unknown>;
  if ("rasterize" in config) {
    const rasterize = config.rasterize as { opacity?: number } | undefined;
    const post = config.post as Record<string, unknown> | undefined;
    const { background: _oldColor, ...postRest } = post ?? {};
    void _oldColor;
    config.post = {
      ...postRest,
      lineOpacity: rasterize?.opacity ?? 0.7,
    };
    delete config.rasterize;
  }
  if (!config.background) config.background = { ...DEFAULT_BACKGROUND };
  const coloring = config.coloring as Record<string, unknown> | undefined;
  if (coloring && !("widthBoost" in coloring)) config.coloring = { ...coloring, ...DEFAULT_BOOSTS };
  return config as unknown as Config;
}
