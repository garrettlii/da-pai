import { describe, expect, it } from "vitest";
import { createPlayingState, getPlayerView, type GameState, type Seat } from "../src/index.js";
import { cs, expectError, ids, idsOf, run } from "./helpers.js";

/**
 * Level 2, spades trump, dealer/leader North (seat 0). Opponents are West (1)
 * and East (3); partner is South (2).
 */
function oneDeck(hands: [string, string, string, string]): GameState {
  return createPlayingState({ deckMode: "one-deck", trumpSuit: "spades", hands: hands.map(cs) as never });
}
function twoDeck(hands: [string, string, string, string]): GameState {
  return createPlayingState({ deckMode: "two-deck", trumpSuit: "spades", hands: hands.map(cs) as never });
}

function lead(state: GameState, cards: string) {
  return run(state, { type: "PLAY_CARDS", seat: 0, cardIds: ids(cards) });
}

describe("one-deck throws", () => {
  it("a throw of the top remaining cards succeeds", () => {
    const s = oneDeck(["AH KH QH", "JH 3D 4D", "10H 5D 6D", "9H 7D 8D"]);
    const { state, events } = lead(s, "AH KH QH");
    expect(state.round.currentTrick?.plays[0]?.cards.map((c) => c.id).sort()).toEqual(ids("AH KH QH").sort());
    expect(events.some((e) => e.type === "THROW_FAILED")).toBe(false);
  });

  it("fails if an opponent can beat one card, forcing the weakest relevant card", () => {
    const s = oneDeck(["KH QH 3C", "AH 3D 4D", "10H 5D 6D", "9H 7D 8D"]);
    const { state, events } = lead(s, "KH QH");
    const failure = events.find((e) => e.type === "THROW_FAILED");
    expect(failure).toMatchObject({ type: "THROW_FAILED", seat: 0 });
    expect(state.round.currentTrick?.plays[0]?.cards.map((c) => c.id)).toEqual(ids("QH"));
    expect(state.round.hands[0].map((c) => c.id)).toContain("0-KH");
    expect(state.round.turn).toBe(1);
  });

  it("A♦ K♦ J♦ with Q♦ held by an opponent forces J♦", () => {
    const s = oneDeck(["AD KD JD", "QD 3C 4C", "5H 6H 7H", "8H 9H 10H"]);
    const { state } = lead(s, "AD KD JD");
    expect(state.round.currentTrick?.plays[0]?.cards.map((c) => c.id)).toEqual(ids("JD"));
  });

  it("only opponents matter: a partner holding a higher card does not break the throw", () => {
    const s = oneDeck(["KH QH 3C", "JH 3D 4D", "AH 5D 6D", "9H 7D 8D"]);
    const { events } = lead(s, "KH QH");
    expect(events.some((e) => e.type === "THROW_FAILED")).toBe(false);
  });

  it("does not leak the beating card or the opponent who holds it", () => {
    const s = oneDeck(["KH QH 3C", "AH 3D 4D", "10H 5D 6D", "9H 7D 8D"]);
    const { state, events } = lead(s, "KH QH");
    const failure = events.find((e) => e.type === "THROW_FAILED");
    expect(Object.keys(failure ?? {}).sort()).toEqual(["attempted", "forced", "seat", "type"]);
    expect(JSON.stringify(events)).not.toContain("0-AH");
    for (const seat of [0, 2, 3] as Seat[]) {
      const view = getPlayerView(state, seat);
      expect(JSON.stringify(view)).not.toContain("0-AH");
      expect(Object.keys(view.lastThrowFailure ?? {}).sort()).toEqual(["attempted", "forced", "seat"]);
    }
  });
});

describe("two-deck throws", () => {
  it("a safe combination succeeds", () => {
    // A♥A♥ pair and K♥ single: the other K♥ is with the partner, no opponent has a higher single or pair.
    const s = twoDeck(["AH AH#1 KH", "QH QH#1 3D", "KH#1 3C 4C", "JH 5D 6D"]);
    const { state, events } = lead(s, "AH AH#1 KH");
    expect(events.some((e) => e.type === "THROW_FAILED")).toBe(false);
    expect(state.round.currentTrick?.plays[0]?.cards).toHaveLength(3);
  });

  it("a beatable single causes failure", () => {
    const s = twoDeck(["AH AH#1 QH", "KH 3D 4D", "5C 3C 4C", "JH 5D 6D"]);
    const { state } = lead(s, "AH AH#1 QH");
    expect(state.round.currentTrick?.plays[0]?.cards.map((c) => c.id)).toEqual(ids("QH"));
  });

  it("a beatable pair causes failure and the pair is played intact", () => {
    const s = twoDeck(["AH QH QH#1", "KH KH#1 3D", "AH#1 3C 4C", "JH 5D 6D"]);
    const { state } = lead(s, "AH QH QH#1");
    expect(idsOf(state.round.currentTrick?.plays[0]?.cards ?? [])).toEqual(idsOf(cs("QH QH#1")));
  });

  it("a beatable tractor causes failure and the tractor is played intact", () => {
    const s = twoDeck(["AH 9H 9H#1 8H 8H#1", "JH JH#1 10H 10H#1 3D", "AH#1 3C 4C 5C 6C", "4H 5D 6D 7D 8D"]);
    const { state } = lead(s, "AH 9H 9H#1 8H 8H#1");
    expect(idsOf(state.round.currentTrick?.plays[0]?.cards ?? [])).toEqual(idsOf(cs("9H 9H#1 8H 8H#1")));
  });

  it("a longer opponent tractor beats a shorter tractor component", () => {
    const s = twoDeck(["AH 9H 9H#1 8H 8H#1 3S", "KH KH#1 QH QH#1 JH JH#1", "AH#1 3C 4C 5C 6C 7C", "4H 5D 6D 7D 8D 9D"]);
    const { state } = lead(s, "AH 9H 9H#1 8H 8H#1");
    expect(state.round.currentTrick?.plays[0]?.cards).toHaveLength(4);
  });

  it("when several components fail, the weakest one is forced: K♦ + 10♦10♦ → 10♦10♦", () => {
    const s = twoDeck(["KD 10D 10D#1", "AD JD JD#1", "3C 4C 5C", "3H 4H 5H"]);
    const { state, events } = lead(s, "KD 10D 10D#1");
    expect(idsOf(state.round.currentTrick?.plays[0]?.cards ?? [])).toEqual(idsOf(cs("10D 10D#1")));
    expect(events.find((e) => e.type === "THROW_FAILED")).toBeDefined();
  });

  it("only failed components are candidates: K♦ beatable, 10♦10♦ safe → K♦", () => {
    const s = twoDeck(["KD 10D 10D#1", "AD 3C 4C", "5C 6C 7C", "3H 4H 5H"]);
    const { state } = lead(s, "KD 10D 10D#1");
    expect(state.round.currentTrick?.plays[0]?.cards.map((c) => c.id)).toEqual(ids("KD"));
  });

  it("does not leak hidden opponent information", () => {
    const s = twoDeck(["KD 10D 10D#1", "AD JD JD#1", "3C 4C 5C", "3H 4H 5H"]);
    const { state, events } = lead(s, "KD 10D 10D#1");
    const hidden = ["0-AD", "0-JD", "1-JD"];
    for (const id of hidden) expect(JSON.stringify(events)).not.toContain(id);
    for (const seat of [0, 2, 3] as Seat[]) {
      const json = JSON.stringify(getPlayerView(state, seat));
      for (const id of hidden) expect(json).not.toContain(id);
    }
  });

  it("mixed effective suits cannot be thrown", () => {
    const s = twoDeck(["AH AS 3D", "QH 3C 4D", "5C 6C 7C", "3H 4H 5H"]);
    expectError(s, { type: "PLAY_CARDS", seat: 0, cardIds: ids("AH AS") }, "LEAD_MUST_BE_SINGLE_SUIT");
  });
});
