/**
 * 造反 — revolting against a pointless hand (house rule from the project owner).
 *
 * Between the end of dealing and the bury, a player holding no points (one
 * deck) or at most 15 (two decks) may force a redeal. The deal is then up for
 * grabs again (抢庄), with each team declaring its own level.
 */
import { describe, expect, it } from "vitest";
import {
  arrangeDeck,
  canRevolt,
  chooseBotCommand,
  createDeck,
  createGame,
  createSeededRng,
  getDeclarationOptions,
  getPlayerView,
  pointValue,
  type Card,
  type GameState,
  type Seat,
} from "../src/index.js";
import { cs, dealCards, expectError, ids, run } from "./helpers.js";

const NO_POINTS = "3S 4S 6S 8S 9S JS QS AS 3H 4H 6H 8H";
const rng = () => createSeededRng("revolt");

/** Team A (seat 0 deals) defends at 7, Team B is still at 2; `hand` goes to `seat`. Nobody declares. */
function dealt(seat: Seat, hand: string, kitty = ""): GameState {
  const deck = arrangeDeck({ deckMode: "one-deck", dealer: 0, hands: { [seat]: cs(hand) }, kitty: cs(kitty) });
  return run(createGame({ deckMode: "one-deck", deck, firstDealer: 0, teamLevels: { A: "7", B: "2" } }), { type: "DEAL_ALL" }).state;
}

/** Reveals the kitty until its 7 sets trump and the dealer has picked it up. */
function toBury(state: GameState): GameState {
  let s = state;
  while (s.phase === "KITTY_TRUMP_REVEAL") s = run(s, { type: "ADVANCE_KITTY_REVEAL" }).state;
  expect(s.phase).toBe("DEALER_BURY");
  return s;
}

/** Seat 1 (Team B) revolts, and the given cards are dealt first in the new deal. */
function afterRevolt(hands: Partial<Record<Seat, string>>, mode: "one-deck" | "two-deck" = "one-deck"): GameState {
  const deckOf = (h: Partial<Record<Seat, Card[]>>) => arrangeDeck({ deckMode: mode, dealer: 0, hands: h });
  const poor = createDeck(mode === "one-deck" ? 1 : 2).filter((c) => pointValue(c) === 0).slice(0, mode === "one-deck" ? 12 : 25);
  const before = run(createGame({ deckMode: mode, deck: deckOf({ 1: poor }), firstDealer: 0, teamLevels: { A: "7", B: "2" } }), { type: "DEAL_ALL" }).state;
  const deck = deckOf(Object.fromEntries(Object.entries(hands).map(([s, t]) => [s, cs(t)])));
  return run(before, { type: "REVOLT", seat: 1 }, { deck }).state;
}

describe("造反 — who may revolt, and when", () => {
  it("a player with no points may revolt once dealing is complete; others may not", () => {
    const s = dealt(1, NO_POINTS);
    expect(canRevolt(s, 1)).toBe(true);
    expect(getPlayerView(s, 1).canRevolt).toBe(true);
    const rich = dealt(1, NO_POINTS.replace("3S", "5S"));
    expect(getPlayerView(rich, 1).canRevolt).toBe(false);
    expectError(rich, { type: "REVOLT", seat: 1 }, "CANNOT_REVOLT");
  });

  it("not during dealing, and not once the kitty is buried", () => {
    const fresh = createGame({ deckMode: "one-deck", rng: rng() });
    expect(getPlayerView(fresh, 0).canRevolt).toBe(false); // an empty hand has no points either
    expectError(fresh, { type: "REVOLT", seat: 0 }, "WRONG_PHASE");
    let s = toBury(dealt(1, NO_POINTS, "7C"));
    expect(canRevolt(s, 1)).toBe(true); // the others may still revolt while the dealer buries
    s = run(s, { type: "BURY_CARDS", seat: 0, cardIds: s.round.hands[0].slice(0, 6).map((c) => c.id) }).state;
    expect(canRevolt(s, 1)).toBe(false);
    expectError(s, { type: "REVOLT", seat: 1 }, "WRONG_PHASE");
  });

  it("the dealer's picked-up kitty counts toward their hand", () => {
    const withPoints = dealt(0, NO_POINTS, "7C 10C");
    expect(canRevolt(withPoints, 0)).toBe(true);
    expect(canRevolt(toBury(withPoints), 0)).toBe(false);
    expect(canRevolt(toBury(dealt(0, NO_POINTS, "7C 9C 8C JC QC AC")), 0)).toBe(true);
  });

  it("two decks allow up to 15 points", () => {
    const poor = createDeck(2).filter((c) => pointValue(c) === 0);
    const withPoints = (points: string): GameState => {
      const cards = cs(points);
      const hand = [...cards, ...poor.slice(0, 25 - cards.length)];
      const deck = arrangeDeck({ deckMode: "two-deck", dealer: 0, hands: { 1: hand } });
      return run(createGame({ deckMode: "two-deck", deck, firstDealer: 0 }), { type: "DEAL_ALL" }).state;
    };
    expect(canRevolt(withPoints("5S KS"), 1)).toBe(true);
    expect(canRevolt(withPoints("10S KS"), 1)).toBe(false);
  });
});

describe("造反 — the deal is up for grabs again", () => {
  it("reshuffles, wipes trump and reopens 抢庄 in the same round", () => {
    const s = toBury(dealt(1, NO_POINTS, "7C"));
    expectError(s, { type: "REVOLT", seat: 1 }, "MISSING_RNG");
    const result = run(s, { type: "REVOLT", seat: 1 }, { rng: rng() });
    expect(result.events).toEqual([{ type: "REVOLTED", seat: 1 }]);
    expect(result.state).toMatchObject({ phase: "DEALING_AND_DECLARING", roundNumber: s.roundNumber, teamLevels: { A: "7", B: "2" } });
    expect(result.state.round).toMatchObject({ dealerByDeclaration: true, redeals: 1, dealtCount: 0, trump: null, declaration: null, turn: null });
    expect(result.state.round.hands.every((h) => h.length === 0)).toBe(true);
    // Until someone declares, each player sees their own team's level.
    expect(getPlayerView(result.state, 0)).toMatchObject({ levelRank: "7", declareRank: "7" });
    expect(getPlayerView(result.state, 1)).toMatchObject({ levelRank: "2", declareRank: "2" });
  });

  it("the attackers steal the deal by showing their own level, which becomes the level for everyone", () => {
    let s = dealCards(afterRevolt({ 0: "7H", 1: "2C 7S" }), 6);
    expectError(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ids("7S") }, "INVALID_TRUMP_DECLARATION");
    const declared = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ids("2C") });
    s = declared.state;
    expect(declared.events).toContainEqual({ type: "DEALER_CHANGED", dealer: 1, defendingTeam: "B" });
    expect(s).toMatchObject({ dealer: 1, defendingTeam: "B", levelRank: "2", teamLevels: { A: "7", B: "2" } });
    expect(getPlayerView(s, 0)).toMatchObject({ levelRank: "2", declareRank: "7" });
    expect(run(s, { type: "DEAL_ALL" }).state.phase).toBe("DEALER_BURY");
  });

  it("the old defenders keep control by showing theirs first", () => {
    const s = run(dealCards(afterRevolt({ 0: "7H", 1: "2C" }), 2), { type: "DECLARE_TRUMP", seat: 0, cardIds: ids("7H") }).state;
    expect(s).toMatchObject({ dealer: 0, defendingTeam: "A", levelRank: "7" });
    expectError(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ids("2C") }, "SINGLE_CANNOT_OVERRIDE_SINGLE");
  });

  it("two decks: a pair of one team's level overrides the other team's single and takes the deal", () => {
    let s = dealCards(afterRevolt({ 0: "7H", 1: "2C 2C#1" }, "two-deck"), 6);
    s = run(s, { type: "DECLARE_TRUMP", seat: 0, cardIds: ids("7H") }).state;
    const view = getPlayerView(s, 1);
    expect(getDeclarationOptions(view.hand, view.declaration, view.declareRank, view.rules)).toMatchObject([{ kind: "pair", suit: "clubs" }]);
    s = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ids("2C 2C#1") }).state;
    expect(s).toMatchObject({ dealer: 1, defendingTeam: "B", levelRank: "2" });
    expect(s.round.trump?.suit).toBe("clubs");
  });

  it("nobody declaring means a last call and another redeal, not 翻底牌", () => {
    let s = run(afterRevolt({}), { type: "DEAL_ALL" }).state;
    expect(s.phase).toBe("TRUMP_FINALIZATION");
    s = run(s, { type: "FINALIZE_TRUMP" }, { rng: rng() }).state;
    expect(s.round).toMatchObject({ dealerByDeclaration: true, redeals: 2 });
  });
});

describe("造反 — bots", () => {
  it("attackers revolt when they can; defenders keep the deal they have", () => {
    const choose = (s: GameState, seat: Seat) => chooseBotCommand(getPlayerView(s, seat), rng(), { declareChance: 0 });
    expect(choose(toBury(dealt(1, NO_POINTS, "7C")), 1)).toEqual({ type: "REVOLT", seat: 1 });
    expect(choose(toBury(dealt(2, NO_POINTS, "7C")), 2)).toBeNull();
  });
});
