import { describe, expect, it } from "vitest";
import {
  buildEffectiveRankLadder,
  compareCards,
  getCardStrength,
  getEffectiveSuit,
  parseCard,
  sortCardsForDisplay,
} from "../src/index.js";
import { cs, ctx } from "./helpers.js";

const c = parseCard;

describe("effective suits (level 7, clubs trump)", () => {
  const k = ctx("7", "clubs");

  it("level cards leave their printed suits and become trump", () => {
    expect(getEffectiveSuit(c("7H"), k)).toBe("trump");
    expect(getEffectiveSuit(c("7S"), k)).toBe("trump");
    expect(getEffectiveSuit(c("7C"), k)).toBe("trump");
  });

  it("ordinary trump-suit cards and jokers are trump; other suits keep their suit", () => {
    expect(getEffectiveSuit(c("2C"), k)).toBe("trump");
    expect(getEffectiveSuit(c("SJ"), k)).toBe("trump");
    expect(getEffectiveSuit(c("BJ"), k)).toBe("trump");
    expect(getEffectiveSuit(c("AH"), k)).toBe("hearts");
  });

  it("ranks trump: BJ > SJ > 7♣ > 7♠ = 7♥ = 7♦ > A♣ > … > 8♣ > 6♣ > … > 2♣", () => {
    const order = cs("BJ SJ 7C 7S AC KC QC JC 10C 9C 8C 6C 5C 4C 3C 2C");
    for (let i = 1; i < order.length; i++) {
      expect(compareCards(order[i - 1]!, order[i]!, k)).toBeGreaterThan(0);
    }
    expect(getCardStrength(c("7S"), k)).toBe(getCardStrength(c("7H"), k));
    expect(getCardStrength(c("7H"), k)).toBe(getCardStrength(c("7D"), k));
    expect(compareCards(c("7H"), c("7S"), k)).toBe(0);
  });

  it("the trump-suit level card outranks off-suit level cards", () => {
    expect(compareCards(c("7C"), c("7H"), k)).toBeGreaterThan(0);
  });

  it("ordinary suits skip the level rank: 8♥ and 6♥ are adjacent", () => {
    expect(getCardStrength(c("8H"), k) - getCardStrength(c("6H"), k)).toBe(1);
    const order = cs("AH KH QH JH 10H 9H 8H 6H 5H 4H 3H 2H");
    for (let i = 1; i < order.length; i++) expect(compareCards(order[i - 1]!, order[i]!, k)).toBeGreaterThan(0);
  });

  it("trump beats any non-trump; different non-trump suits are incomparable", () => {
    expect(compareCards(c("2C"), c("AH"), k)).toBeGreaterThan(0);
    expect(compareCards(c("AH"), c("2C"), k)).toBeLessThan(0);
    expect(compareCards(c("AH"), c("2S"), k)).toBe(0);
  });
});

describe("effective-rank ladders", () => {
  it("trump ladder has consecutive strengths matching getCardStrength", () => {
    const k = ctx("7", "clubs");
    const ladder = buildEffectiveRankLadder("trump", k);
    expect(ladder).toHaveLength(16);
    ladder.forEach((rung, i) => expect(rung.strength).toBe(i));
    const offLevel = ladder.find((r) => r.faces.includes("7H"));
    expect(offLevel?.faces.sort()).toEqual(["7D", "7H", "7S"]);
    expect(ladder.at(-1)?.faces).toEqual(["BJ"]);
    expect(ladder.at(-2)?.faces).toEqual(["SJ"]);
    expect(ladder.at(-3)?.faces).toEqual(["7C"]);
  });

  it("non-trump ladder omits the level rank", () => {
    const ladder = buildEffectiveRankLadder("hearts", ctx("7", "clubs"));
    expect(ladder.flatMap((r) => r.faces)).toEqual(["2H", "3H", "4H", "5H", "6H", "8H", "9H", "10H", "JH", "QH", "KH", "AH"]);
  });

  it("level A: K tops ordinary suits; A♣ sits just below the jokers in trump", () => {
    const k = ctx("A", "clubs");
    expect(getCardStrength(c("KH"), k)).toBe(11);
    expect(compareCards(c("AC"), c("AH"), k)).toBeGreaterThan(0);
    expect(compareCards(c("AH"), c("KC"), k)).toBeGreaterThan(0);
    expect(compareCards(c("SJ"), c("AC"), k)).toBeGreaterThan(0);
  });

  it("level 2: A tops ordinary suits and 3 is the lowest", () => {
    const k = ctx("2", "spades");
    expect(getCardStrength(c("3H"), k)).toBe(0);
    expect(getCardStrength(c("AH"), k)).toBe(11);
  });
});

describe("display sort", () => {
  it("groups trump first, strongest first", () => {
    const k = ctx("7", "clubs");
    const sorted = sortCardsForDisplay(cs("3H 7H BJ 2C AS AH"), k).map((x) => x.id);
    expect(sorted).toEqual(["0-BJ", "0-7H", "0-2C", "0-AS", "0-AH", "0-3H"]);
  });
});
