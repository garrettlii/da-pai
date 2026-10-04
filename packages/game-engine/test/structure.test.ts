import { describe, expect, it } from "vitest";
import {
  compareVectors,
  createSeededRng,
  decompose,
  findPairs,
  isPair,
  isTractor,
  ONE_DECK_RULES,
  shapeOf,
  structureProfile,
  TWO_DECK_RULES,
  type Card,
  type LeadShape,
} from "../src/index.js";
import { cs, ctx } from "./helpers.js";

const R2 = TWO_DECK_RULES;
const L7 = ctx("7", "clubs");

describe("pairs (two-deck only)", () => {
  it("same printed card twice is a pair, including jokers", () => {
    expect(isPair(cs("8H 8H#1"), R2)).toBe(true);
    expect(isPair(cs("SJ SJ#1"), R2)).toBe(true);
    expect(isPair(cs("BJ BJ#1"), R2)).toBe(true);
  });

  it("same rank of different suits, or different jokers, is not a pair", () => {
    expect(isPair(cs("8H 8S"), R2)).toBe(false);
    expect(isPair(cs("7H 7S"), R2)).toBe(false);
    expect(isPair(cs("BJ SJ"), R2)).toBe(false);
  });

  it("one-deck rules never form pairs", () => {
    expect(isPair(cs("8H 8H#1"), ONE_DECK_RULES)).toBe(false);
  });
});

describe("tractors (two-deck only)", () => {
  it("level-rank gaps: with 7 as level, 8♥8♥ + 6♥6♥ is a tractor", () => {
    expect(isTractor(cs("8H 8H#1 6H 6H#1"), L7, R2)).toBe(true);
  });

  it("7♥7♥ + 6♥6♥ is not a hearts tractor because 7♥ is trump", () => {
    expect(isTractor(cs("7H 7H#1 6H 6H#1"), L7, R2)).toBe(false);
  });

  it("non-adjacent pairs are not a tractor", () => {
    expect(isTractor(cs("AH AH#1 QH QH#1"), L7, R2)).toBe(false);
    expect(isTractor(cs("AH AH#1 KH KH#1 QH QH#1"), L7, R2)).toBe(true);
  });

  it("trump tractors follow the trump ladder", () => {
    expect(isTractor(cs("BJ BJ#1 SJ SJ#1"), L7, R2)).toBe(true);
    expect(isTractor(cs("SJ SJ#1 7C 7C#1"), L7, R2)).toBe(true);
    expect(isTractor(cs("7C 7C#1 7H 7H#1"), L7, R2)).toBe(true);
    expect(isTractor(cs("7S 7S#1 AC AC#1"), L7, R2)).toBe(true);
    expect(isTractor(cs("AC AC#1 KC KC#1"), L7, R2)).toBe(true);
  });

  it("equal-strength off-suit level pairs are not adjacent", () => {
    expect(isTractor(cs("7H 7H#1 7S 7S#1"), L7, R2)).toBe(false);
    expect(isTractor(cs("7C 7C#1 7H 7H#1 7S 7S#1"), L7, R2)).toBe(false);
  });

  it("pairs from different effective suits are not a tractor", () => {
    expect(isTractor(cs("AH AH#1 KS KS#1"), L7, R2)).toBe(false);
  });

  it("one-deck rules never form tractors", () => {
    expect(isTractor(cs("8H 8H#1 6H 6H#1"), L7, ONE_DECK_RULES)).toBe(false);
  });
});

describe("canonical decomposition", () => {
  it("longest tractors, then pairs, then singles", () => {
    const comps = decompose(cs("AH AH#1 KH KH#1 QH QH#1 9H 9H#1 5H"), L7, R2);
    expect(comps.map((c) => c.type)).toEqual(["tractor", "pair", "single"]);
    expect(comps[0]?.cards).toHaveLength(6);
  });

  it("K♦ Q♦Q♦ 10♦10♦ (level 7): two pairs and a single — J sits between Q and 10", () => {
    const comps = decompose(cs("KD QD QD#1 10D 10D#1"), L7, R2);
    expect(comps.map((c) => c.type)).toEqual(["pair", "pair", "single"]);
  });

  it("K♦ Q♦Q♦ 10♦10♦ with J as level: Q♦Q♦10♦10♦ is a tractor", () => {
    const comps = decompose(cs("KD QD QD#1 10D 10D#1"), ctx("J", "clubs"), R2);
    expect(comps.map((c) => c.type)).toEqual(["tractor", "single"]);
  });

  it("multiple off-suit level pairs: only one can sit in a tractor", () => {
    const comps = decompose(cs("SJ SJ#1 7C 7C#1 7H 7H#1 7S 7S#1 AC AC#1"), L7, R2);
    expect(comps.map((c) => c.type)).toEqual(["tractor", "pair"]);
    expect(comps[0]?.type === "tractor" && comps[0].pairCount).toBe(4);
  });

  it("one-deck decomposes every card into singles", () => {
    expect(decompose(cs("AH KH QH"), L7, ONE_DECK_RULES).every((c) => c.type === "single")).toBe(true);
  });
});

describe("structure profile", () => {
  const shape3: LeadShape = { size: 6, tractorLengths: [3], totalPairs: 3, singles: 0 };

  it("3-tractor lead vs 2-tractor + separate pair → [2] and 3 pairs", () => {
    const p = structureProfile(cs("9H 9H#1 8H 8H#1 4H 4H#1 KH"), shape3, L7, R2);
    expect(p).toEqual({ tractorVector: [2], pairs: 3 });
  });

  it("caps runs at the lead's tractor lengths and splits long runs optimally", () => {
    const shape: LeadShape = { size: 10, tractorLengths: [3, 2], totalPairs: 5, singles: 0 };
    const p = structureProfile(cs("AH AH#1 KH KH#1 QH QH#1 JH JH#1 10H 10H#1"), shape, L7, R2);
    expect(p.tractorVector).toEqual([3, 2]);
  });

  it("one-deck profile is always empty", () => {
    expect(structureProfile(cs("9H 9H#1 8H 8H#1"), shape3, L7, ONE_DECK_RULES)).toEqual({ tractorVector: [], pairs: 0 });
  });

  /** Independent brute force: try every assignment of disjoint consecutive runs to groups. */
  function bruteForceVector(cards: Card[], caps: number[]): number[] {
    const units = findPairs(cards, L7);
    let best: number[] = [];
    const used = new Array<boolean>(units.length).fill(false);
    const recurse = (g: number, acc: number[]): void => {
      if (g === caps.length) {
        const v = acc.filter((x) => x >= 2).sort((a, b) => b - a);
        if (compareVectors(v, best) > 0) best = v;
        return;
      }
      recurse(g + 1, acc);
      // enumerate runs: choose a start unit, then extend downward by strength-1 using unused units
      const extend = (run: number[], last: number): void => {
        if (run.length >= 2) recurse(g + 1, [...acc, run.length]);
        if (run.length >= (caps[g] as number)) return;
        units.forEach((u, i) => {
          if (!used[i] && u.strength === last - 1) {
            used[i] = true;
            extend([...run, i], u.strength);
            used[i] = false;
          }
        });
      };
      units.forEach((u, i) => {
        if (!used[i]) {
          used[i] = true;
          extend([i], u.strength);
          used[i] = false;
        }
      });
    };
    recurse(0, []);
    return best;
  }

  it("matches an exhaustive search on random trump hands", () => {
    const rng = createSeededRng("profile-fuzz");
    const pool = cs(
      "BJ BJ#1 SJ SJ#1 7C 7C#1 7H 7H#1 7S 7S#1 7D 7D#1 AC AC#1 KC KC#1 QC QC#1 JC JC#1 10C 10C#1 9C 9C#1 8C 8C#1 6C 6C#1",
    );
    for (let trial = 0; trial < 300; trial++) {
      const hand = pool.filter(() => rng.nextInt(100) < 45);
      const caps = [[2], [3], [2, 2], [3, 2], [4], [2, 2, 2], [4, 3]][rng.nextInt(7)] as number[];
      const shape: LeadShape = { size: 0, tractorLengths: caps, totalPairs: caps.reduce((a, b) => a + b, 0), singles: 0 };
      expect(structureProfile(hand, shape, L7, R2).tractorVector).toEqual(bruteForceVector(hand, caps));
    }
  });

  it("shapeOf summarises components", () => {
    const comps = decompose(cs("AH AH#1 KH KH#1 9H 9H#1 5H"), L7, R2);
    expect(shapeOf(comps)).toEqual({ size: 7, tractorLengths: [2], totalPairs: 3, singles: 1 });
  });
});
