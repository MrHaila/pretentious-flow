import { randomName } from "../lib/names.js";

/** Mint dependencies — injectable so tests need no storage, fs, or rng. */
export interface MintNameOptions {
  /** True when a candidate is taken (stored or reserved) and must be re-rolled past. */
  isTaken: (name: string) => boolean;
  /** Fresh two-word roll; defaults to the dictionary source. */
  roll?: () => string;
}

/**
 * The one minting truth for Snapshot names (a Snapshot's name is its Seed).
 * Roll a fresh two-word name; identical rolls re-roll past taken names —
 * collisions in storage AND reserved bundled defaults — and only pathological
 * exhaustion falls back to number suffixes.
 */
export function mintName({ isTaken, roll = randomName }: MintNameOptions): string {
  let base = roll();
  for (let i = 0; i < 8 && isTaken(base); i++) base = roll();
  let name = base;
  for (let i = 2; isTaken(name); i++) name = `${base}-${i}`;
  return name;
}
