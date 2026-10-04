import { describe, expect, it } from "vitest";
import { createDeck, createSeededRng, dealSeat } from "@shengji/game-engine";
import { tutorialDeck, TUTORIAL_SEAT } from "../src/index.js";

describe("tutorialDeck", () => {
  it("is a full one-deck permutation that deals the tutorial player a 2 as their third card", () => {
    for (const seed of ["a", "b", "c", "d", "e", "f"]) {
      const deck = tutorialDeck(createSeededRng(seed));
      expect(deck.map((c) => c.id).sort()).toEqual(createDeck(1).map((c) => c.id).sort());
      const third = deck[8]!;
      expect(dealSeat(0, 8)).toBe(TUTORIAL_SEAT);
      expect(third.kind === "standard" && third.rank === "2").toBe(true);
    }
  });
});
