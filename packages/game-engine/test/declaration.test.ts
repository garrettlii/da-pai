import { describe, expect, it } from "vitest";
import {
  arrangeDeck,
  createGame,
  getDeclarationOptions,
  getPlayerView,
  ONE_DECK_RULES,
  TWO_DECK_RULES,
  type GameState,
} from "../src/index.js";
import { cs, dealCards, expectError, run } from "./helpers.js";

/**
 * Level 2, fixed dealer North (as in every round after the first). Seat s
 * receives its j-th card at deal index 4j + s. First-round 抢庄 is in firstDeal.test.ts.
 */
function oneDeckGame(hands: Record<number, string>): GameState {
  const deck = arrangeDeck({ deckMode: "one-deck", dealer: 0, hands: Object.fromEntries(Object.entries(hands).map(([s, t]) => [s, cs(t)])) });
  return createGame({ deckMode: "one-deck", deck, firstDealer: 0 });
}

function twoDeckGame(hands: Record<number, string>): GameState {
  const deck = arrangeDeck({ deckMode: "two-deck", dealer: 0, hands: Object.fromEntries(Object.entries(hands).map(([s, t]) => [s, cs(t)])) });
  return createGame({ deckMode: "two-deck", deck, firstDealer: 0 });
}

describe("trump declaration — one deck", () => {
  it("a single level card establishes trump and stays in the declarer's hand", () => {
    let s = dealCards(oneDeckGame({ 1: "2H" }), 2);
    s = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H"] }).state;
    expect(s.round.trump).toEqual({ source: "declaration", suit: "hearts" });
    expect(s.round.declaration?.kind).toBe("single");
    expect(s.round.hands[1].map((c) => c.id)).toContain("0-2H");
    // Publicly visible to everyone
    expect(getPlayerView(s, 3).declaration?.cards.map((c) => c.id)).toEqual(["0-2H"]);
  });

  it("a player can only declare with cards already received", () => {
    const s = dealCards(oneDeckGame({ 1: "3D 2H" }), 4); // 2H is seat 1's second card (index 5)
    expectError(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H"] }, "CARD_NOT_IN_HAND");
  });

  it("a different single cannot override an existing single", () => {
    let s = dealCards(oneDeckGame({ 1: "2H", 2: "2S" }), 3);
    s = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H"] }).state;
    expectError(s, { type: "DECLARE_TRUMP", seat: 2, cardIds: ["0-2S"] }, "SINGLE_CANNOT_OVERRIDE_SINGLE");
  });

  it("pairs cannot declare in one-deck mode (different-suit level cards are not a pair)", () => {
    const s = dealCards(oneDeckGame({ 1: "2H 2S" }), 6);
    expectError(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H", "0-2S"] }, "INVALID_TRUMP_DECLARATION");
  });

  it("jokers cannot declare, alone or alongside a level card", () => {
    const s = dealCards(oneDeckGame({ 1: "SJ 2H" }), 6);
    expectError(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-SJ"] }, "JOKER_CANNOT_DECLARE");
    expectError(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-SJ", "0-2H"] }, "JOKER_CANNOT_DECLARE");
  });

  it("non-level cards cannot declare", () => {
    const s = dealCards(oneDeckGame({ 1: "3H" }), 2);
    expectError(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-3H"] }, "INVALID_TRUMP_DECLARATION");
  });

  it("a one-deck single locks trump: after dealing the dealer goes straight to burying", () => {
    let s = dealCards(oneDeckGame({ 1: "2H" }), 2);
    s = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H"] }).state;
    s = run(s, { type: "DEAL_ALL" }).state;
    expect(s.phase).toBe("DEALER_BURY");
    expect(s.round.hands[0]).toHaveLength(18);
    expect(s.round.trump?.suit).toBe("hearts");
  });

  it("declaring is rejected outside declaration phases", () => {
    let s = dealCards(oneDeckGame({ 1: "2H" }), 2);
    s = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H"] }).state;
    s = run(s, { type: "DEAL_ALL" }).state;
    expectError(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H"] }, "WRONG_PHASE");
  });
});

describe("trump declaration — two decks (反主)", () => {
  // Seat 1 gets 2H at indices 1 and 5; seat 2 gets 2S at 2 and 6; seat 3 gets 2C at 3.
  const hands = { 1: "2H 2H#1", 2: "2S 2S#1", 3: "2C" };

  it("an identical pair overrides a single and locks trump", () => {
    let s = dealCards(twoDeckGame(hands), 7);
    s = run(s, { type: "DECLARE_TRUMP", seat: 3, cardIds: ["0-2C"] }).state;
    s = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H", "1-2H"] }).state;
    expect(s.round.trump?.suit).toBe("hearts");
    expect(s.round.declaration).toMatchObject({ seat: 1, kind: "pair", suit: "hearts" });
    expectError(s, { type: "DECLARE_TRUMP", seat: 2, cardIds: ["0-2S", "1-2S"] }, "PAIR_CANNOT_OVERRIDE_PAIR");
    expectError(s, { type: "DECLARE_TRUMP", seat: 3, cardIds: ["0-2C"] }, "TRUMP_ALREADY_LOCKED");
  });

  it("a pair locked during dealing skips the finalization window", () => {
    let s = dealCards(twoDeckGame(hands), 7);
    s = run(s, { type: "DECLARE_TRUMP", seat: 2, cardIds: ["0-2S", "1-2S"] }).state;
    s = run(s, { type: "DEAL_ALL" }).state;
    expect(s.phase).toBe("DEALER_BURY");
    expect(s.round.hands[0]).toHaveLength(33);
  });

  it("a player may reinforce their own single into a pair", () => {
    let s = dealCards(twoDeckGame(hands), 2);
    s = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H"] }).state;
    s = dealCards(s, 4);
    s = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H", "1-2H"] }).state;
    expect(s.round.declaration).toMatchObject({ seat: 1, kind: "pair", suit: "hearts" });
    expect(s.round.declarationHistory).toHaveLength(2);
  });

  it("two different-suit level cards are not a pair", () => {
    const s = dealCards(twoDeckGame({ 1: "2H 2S" }), 6);
    expectError(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H", "0-2S"] }, "INVALID_TRUMP_DECLARATION");
  });

  it("a single leaves a finalization window where a pair may still override", () => {
    let s = dealCards(twoDeckGame(hands), 4);
    s = run(s, { type: "DECLARE_TRUMP", seat: 3, cardIds: ["0-2C"] }).state;
    s = run(s, { type: "DEAL_ALL" }).state;
    expect(s.phase).toBe("TRUMP_FINALIZATION");
    s = run(s, { type: "PASS_DECLARATION", seat: 0 }).state;
    s = run(s, { type: "DECLARE_TRUMP", seat: 2, cardIds: ["0-2S", "1-2S"] }).state;
    expect(s.phase).toBe("DEALER_BURY");
    expect(s.round.trump?.suit).toBe("spades");
  });

  it("finalizes once all four players pass", () => {
    let s = dealCards(twoDeckGame(hands), 4);
    s = run(s, { type: "DECLARE_TRUMP", seat: 3, cardIds: ["0-2C"] }).state;
    s = run(s, { type: "DEAL_ALL" }).state;
    for (const seat of [0, 1, 2] as const) s = run(s, { type: "PASS_DECLARATION", seat }).state;
    expect(s.phase).toBe("TRUMP_FINALIZATION");
    expectError(s, { type: "PASS_DECLARATION", seat: 1 }, "ALREADY_PASSED");
    s = run(s, { type: "PASS_DECLARATION", seat: 3 }).state;
    expect(s.phase).toBe("DEALER_BURY");
    expect(s.round.trump?.suit).toBe("clubs");
  });

  it("the server can finalize on timeout", () => {
    let s = dealCards(twoDeckGame(hands), 4);
    s = run(s, { type: "DECLARE_TRUMP", seat: 3, cardIds: ["0-2C"] }).state;
    s = run(s, { type: "DEAL_ALL" }).state;
    s = run(s, { type: "FINALIZE_TRUMP" }).state;
    expect(s.phase).toBe("DEALER_BURY");
  });
});

describe("declaration options (UI hints)", () => {
  it("offers singles when nothing is declared, and only pairs against a single", () => {
    const hand = cs("2H 2H#1 2S SJ 3D");
    const fresh = getDeclarationOptions(hand, null, "2", TWO_DECK_RULES);
    expect(fresh.map((o) => `${o.kind}:${o.suit}`).sort()).toEqual(["pair:hearts", "single:hearts", "single:spades"]);
    const againstSingle = getDeclarationOptions(hand, { seat: 1, kind: "single", suit: "clubs", cards: cs("2C") }, "2", TWO_DECK_RULES);
    expect(againstSingle.map((o) => `${o.kind}:${o.suit}`)).toEqual(["pair:hearts"]);
    expect(getDeclarationOptions(hand, null, "2", ONE_DECK_RULES).every((o) => o.kind === "single")).toBe(true);
  });
});
