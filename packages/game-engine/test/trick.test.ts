import { describe, expect, it } from "vitest";
import { determineTrickWinner, ONE_DECK_RULES, TWO_DECK_RULES, type RuleSet, type TrumpContext } from "../src/index.js";
import { cs, ctx } from "./helpers.js";

function winner(plays: string[], k: TrumpContext, rules: RuleSet): number {
  return determineTrickWinner(
    plays.map((p) => ({ cards: cs(p) })),
    k,
    rules,
  );
}

describe("single-card tricks", () => {
  const k = ctx("7", "clubs");
  const R = ONE_DECK_RULES;

  it("highest card of the led suit wins", () => {
    expect(winner(["9H", "KH", "3H", "AH"], k, R)).toBe(3);
  });

  it("a discard of another suit never wins", () => {
    expect(winner(["9H", "AS", "3H", "4D"], k, R)).toBe(0);
  });

  it("trump beats the led suit; higher trump beats lower trump", () => {
    expect(winner(["AH", "2C", "KH", "4D"], k, R)).toBe(1);
    expect(winner(["AH", "2C", "7D", "4D"], k, R)).toBe(2);
    expect(winner(["AH", "7D", "7C", "SJ"], k, R)).toBe(3);
  });

  it("equal-strength off-suit level cards: the first played wins", () => {
    expect(winner(["3C", "7H", "7S", "7D"], k, R)).toBe(1);
    expect(winner(["AH", "7S", "7H", "4H"], k, R)).toBe(1);
  });
});

describe("pair tricks (two decks)", () => {
  const k = ctx("7", "clubs");
  const R = TWO_DECK_RULES;

  it("a higher pair of the led suit wins; a split higher card does not", () => {
    expect(winner(["9H 9H#1", "KH KH#1", "AH 3H", "4H 4H#1"], k, R)).toBe(1);
  });

  it("a trump pair ruffs a non-trump pair", () => {
    expect(winner(["AH AH#1", "2C 2C#1", "KH QH", "3S 4S"], k, R)).toBe(1);
  });

  it("two unrelated trumps do not beat a pair", () => {
    expect(winner(["9H 9H#1", "BJ SJ", "3H 4H", "5S 6S"], k, R)).toBe(0);
    expect(winner(["9H 9H#1", "7S 7D", "3H 4H", "5S 6S"], k, R)).toBe(0);
  });

  it("a higher trump pair overruffs", () => {
    expect(winner(["9H 9H#1", "2C 2C#1", "7S 7S#1", "5S 6S"], k, R)).toBe(2);
  });

  it("equal off-suit level pairs: the first one wins", () => {
    expect(winner(["3C 3C#1", "7S 7S#1", "7H 7H#1", "4C 5C"], k, R)).toBe(1);
  });
});

describe("tractor tricks (two decks)", () => {
  const k = ctx("7", "clubs");
  const R = TWO_DECK_RULES;

  it("a trump tractor ruffs a non-trump tractor", () => {
    expect(winner(["AH AH#1 KH KH#1", "3C 3C#1 4C 4C#1", "2H 3H 4H 5H", "2S 3S 4S 5S"], k, R)).toBe(1);
  });

  it("two non-adjacent trump pairs cannot beat a tractor", () => {
    expect(winner(["AH AH#1 KH KH#1", "3C 3C#1 5C 5C#1", "2H 3H 4H 5H", "2S 3S 4S 5S"], k, R)).toBe(0);
  });

  it("a higher same-suit tractor wins", () => {
    expect(winner(["9H 9H#1 8H 8H#1", "AH AH#1 KH KH#1", "2H 3H 4H 5H", "2S 3S 4S 5S"], k, R)).toBe(1);
  });

  it("off-suit level tractor: 7♣7♣ 7♥7♥ beats SJ-less smaller trump tractors", () => {
    expect(winner(["AC AC#1 KC KC#1", "7C 7C#1 7H 7H#1", "3C 3C#1 4C 4C#1", "2S 3S 4S 5S"], k, R)).toBe(1);
  });
});

describe("throw tricks", () => {
  const k = ctx("7", "clubs");

  it("one deck: a same-suit response never beats a throw; a full trump ruff does", () => {
    const R = ONE_DECK_RULES;
    expect(winner(["KH QH", "AH 3H", "2S 3S", "4D 5D"], k, R)).toBe(0);
    expect(winner(["KH QH", "2C 3C", "AH 3H", "4D 5D"], k, R)).toBe(1);
    expect(winner(["KH QH", "2C 3C", "4C 5C", "4D 5D"], k, R)).toBe(2);
    expect(winner(["KH QH", "2C 3S", "4D 5D", "6D 8D"], k, R)).toBe(0); // partial trump is not a ruff
  });

  it("two decks: a ruff must match the throw's structure", () => {
    const R = TWO_DECK_RULES;
    // pair + single throw
    expect(winner(["AH KH KH#1", "2C 3C 4C", "2S 3S 4S", "2D 3D 4D"], k, R)).toBe(0);
    expect(winner(["AH KH KH#1", "2C 3C 3C#1", "2S 3S 4S", "2D 3D 4D"], k, R)).toBe(1);
    expect(winner(["AH KH KH#1", "2C 3C 3C#1", "BJ 4C 4C#1", "2D 3D 4D"], k, R)).toBe(2);
    // the pair decides between ruffs, not the single
    expect(winner(["AH KH KH#1", "2C 4C 4C#1", "BJ 3C 3C#1", "2D 3D 4D"], k, R)).toBe(1);
  });
});
