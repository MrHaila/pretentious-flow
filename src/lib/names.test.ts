import { describe, expect, it } from "vitest";
import { ADJECTIVES, NOUNS, randomName } from "./names";

describe("names", () => {
  it("every word is lowercase ascii — filename-safe as-joined", () => {
    for (const word of [...ADJECTIVES, ...NOUNS]) expect(word).toMatch(/^[a-z]+$/);
  });

  it("no word repeats within or across the lists", () => {
    const all = [...ADJECTIVES, ...NOUNS];
    expect(new Set(all).size).toBe(all.length);
  });

  it("the dictionary is combinatorially large", () => {
    expect(ADJECTIVES.length).toBeGreaterThanOrEqual(100);
    expect(NOUNS.length).toBeGreaterThanOrEqual(100);
  });

  it("even the longest possible name fits the 64-char filename cap", () => {
    const longest = (words: string[]): string =>
      [...words].sort((a, b) => b.length - a.length)[0] ?? "";
    const combo = `${longest(ADJECTIVES)}-${longest(NOUNS)}`;
    expect(combo.length).toBeLessThanOrEqual(64);
  });

  it("a random name is one adjective and one noun, hyphen-joined", () => {
    for (let i = 0; i < 50; i++) {
      const [adjective, noun, ...rest] = randomName().split("-");
      expect(rest).toEqual([]);
      expect(ADJECTIVES).toContain(adjective);
      expect(NOUNS).toContain(noun);
    }
  });
});
