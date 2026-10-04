import { describe, expect, it } from "vitest";
import { createDeck, faceKey, ONE_DECK_RULES, parseCard, pointValue, totalPoints, TWO_DECK_RULES } from "../src/index.js";

describe("deck construction", () => {
  it("one deck has 54 unique cards and deals 12 × 4 + 6", () => {
    const deck = createDeck(1);
    expect(deck).toHaveLength(54);
    expect(new Set(deck.map((c) => c.id)).size).toBe(54);
    expect(deck.filter((c) => c.kind === "joker")).toHaveLength(2);
    expect(ONE_DECK_RULES.cardsPerPlayer * 4 + ONE_DECK_RULES.kittySize).toBe(54);
  });

  it("two decks have 108 physical cards, two copies of every printed card, unique ids", () => {
    const deck = createDeck(2);
    expect(deck).toHaveLength(108);
    expect(new Set(deck.map((c) => c.id)).size).toBe(108);
    const faces = new Map<string, number>();
    for (const c of deck) faces.set(faceKey(c), (faces.get(faceKey(c)) ?? 0) + 1);
    expect(faces.size).toBe(54);
    expect([...faces.values()].every((n) => n === 2)).toBe(true);
    expect(TWO_DECK_RULES.cardsPerPlayer * 4 + TWO_DECK_RULES.kittySize).toBe(108);
  });
});

describe("card identity", () => {
  it("regression: J♠ and the small joker have distinct ids and faces", () => {
    const jackOfSpades = parseCard("JS");
    const smallJoker = parseCard("SJ");
    expect(jackOfSpades.id).not.toBe(smallJoker.id);
    expect(faceKey(jackOfSpades)).not.toBe(faceKey(smallJoker));
    expect(jackOfSpades).toMatchObject({ kind: "standard", suit: "spades", rank: "J" });
    expect(smallJoker).toMatchObject({ kind: "joker", joker: "small" });
  });
});

describe("point cards", () => {
  it("values 5, 10 and K only", () => {
    expect(pointValue(parseCard("5H"))).toBe(5);
    expect(pointValue(parseCard("10S"))).toBe(10);
    expect(pointValue(parseCard("KD"))).toBe(10);
    expect(pointValue(parseCard("AC"))).toBe(0);
    expect(pointValue(parseCard("BJ"))).toBe(0);
  });

  it("one deck = 100 points, two decks = 200 points", () => {
    expect(totalPoints(createDeck(1))).toBe(100);
    expect(totalPoints(createDeck(2))).toBe(200);
    expect(ONE_DECK_RULES.totalPoints).toBe(100);
    expect(TWO_DECK_RULES.totalPoints).toBe(200);
  });

  it("scoring units are 40 and 80", () => {
    expect(ONE_DECK_RULES.baseAttackScore).toBe(40);
    expect(TWO_DECK_RULES.baseAttackScore).toBe(80);
  });
});

describe("rule configuration", () => {
  it("never allows no-trump, and only two-deck has pairs/tractors", () => {
    for (const rules of [ONE_DECK_RULES, TWO_DECK_RULES]) {
      expect(rules.allowNoTrump).toBe(false);
      expect(rules.jokersCanDeclareTrump).toBe(false);
      expect(rules.allowPairToOverridePairTrump).toBe(false);
      expect(rules.kittyPointMultiplier).toBe(2);
    }
    expect(ONE_DECK_RULES.allowPairs).toBe(false);
    expect(ONE_DECK_RULES.allowTractors).toBe(false);
    expect(TWO_DECK_RULES.allowPairs).toBe(true);
    expect(TWO_DECK_RULES.allowTractors).toBe(true);
  });
});
