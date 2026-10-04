import { describe, expect, it } from "vitest";
import { arrangeDeck, createGame, getPlayerView, resolveKittySuitByFrequency, type GameState } from "../src/index.js";
import { cs, expectError, run } from "./helpers.js";

function revealGame(mode: "one-deck" | "two-deck", kitty: string, hands: Record<number, string> = {}): GameState {
  const deck = arrangeDeck({
    deckMode: mode,
    dealer: 0,
    kitty: cs(kitty),
    hands: Object.fromEntries(Object.entries(hands).map(([s, t]) => [s, cs(t)])),
  });
  const s = createGame({ deckMode: mode, deck, firstDealer: 0 });
  return run(s, { type: "DEAL_ALL" }).state;
}

const reveal = (s: GameState): GameState => run(s, { type: "ADVANCE_KITTY_REVEAL" }).state;

describe("suit-frequency fallback", () => {
  it("unique highest suit wins", () => {
    expect(resolveKittySuitByFrequency(cs("3H 4C 5C 6C 8S 9S")).suit).toBe("clubs");
  });

  it("ignores jokers", () => {
    const result = resolveKittySuitByFrequency(cs("SJ BJ 3H 4C 5H 6C"));
    expect(result.counts).toEqual({ clubs: 2, diamonds: 0, hearts: 2, spades: 0 });
    expect(result.suit).toBe("clubs");
  });

  it("A♥ 3♣ K♥ 8♣ 7♦ 9♠ → hearts = clubs = 2, 8♣ is the later tied occurrence → clubs", () => {
    const result = resolveKittySuitByFrequency(cs("AH 3C KH 8C 7D 9S"));
    expect(result.counts).toEqual({ clubs: 2, diamonds: 1, hearts: 2, spades: 1 });
    expect(result.tiedSuits.sort()).toEqual(["clubs", "hearts"]);
    expect(result.suit).toBe("clubs");
  });

  it("tie-break uses the latest occurrence of each tied suit, not the first", () => {
    // spades and hearts both 3; hearts' last card (index 6) came after spades' (index 4)
    expect(resolveKittySuitByFrequency(cs("3S 4H 5S 6D 8S 9H 10H JD")).suit).toBe("hearts");
    // hearts appeared first, but spades' last card came later
    expect(resolveKittySuitByFrequency(cs("3H 4S 5H 6S")).suit).toBe("spades");
  });
});

describe("翻底牌 — kitty reveal when nobody declares", () => {
  it("starts when dealing ends without a declaration", () => {
    const s = revealGame("one-deck", "KH 8C QC 2D 5S 6S");
    expect(s.phase).toBe("KITTY_TRUMP_REVEAL");
    expect(s.round.trump).toBeNull();
    expect(getPlayerView(s, 1).revealedKitty).toEqual([]);
  });

  it("reveals one card at a time to everyone; a level card stops the reveal and sets trump", () => {
    let s = revealGame("one-deck", "KH 8C QC 2D 5S 6S");
    s = reveal(s);
    expect(getPlayerView(s, 2).revealedKitty.map((c) => c.id)).toEqual(["0-KH"]);
    s = reveal(s);
    s = reveal(s);
    expect(s.phase).toBe("KITTY_TRUMP_REVEAL");
    const { state, events } = run(s, { type: "ADVANCE_KITTY_REVEAL" });
    expect(state.round.trump).toMatchObject({ source: "kitty-level-card", suit: "diamonds" });
    expect(state.phase).toBe("DEALER_BURY");
    expect(events.map((e) => e.type)).toContain("TRUMP_FINALIZED");
    // Remaining kitty cards stay hidden; only the 4 revealed are public.
    expect(getPlayerView(state, 1).revealedKitty.map((c) => c.id)).toEqual(["0-KH", "0-8C", "0-QC", "0-2D"]);
    // Dealer picked up the whole kitty.
    expect(state.round.hands[0]).toHaveLength(18);
    expectError(state, { type: "ADVANCE_KITTY_REVEAL" }, "WRONG_PHASE");
  });

  it("players may declare from hand during the reveal, which stops it (one deck locks)", () => {
    let s = revealGame("one-deck", "KH 8C QC 2D 5S 6S", { 3: "2S" });
    s = reveal(s);
    s = reveal(s);
    s = run(s, { type: "DECLARE_TRUMP", seat: 3, cardIds: ["0-2S"] }).state;
    expect(s.round.trump?.suit).toBe("spades");
    expect(s.phase).toBe("DEALER_BURY");
    expect(getPlayerView(s, 1).revealedKitty).toHaveLength(2);
  });

  it("players may declare before the first card is revealed", () => {
    let s = revealGame("one-deck", "KH 8C QC 2D 5S 6S", { 3: "2S" });
    s = run(s, { type: "DECLARE_TRUMP", seat: 3, cardIds: ["0-2S"] }).state;
    expect(s.phase).toBe("DEALER_BURY");
  });

  it("two decks: a single during the reveal opens a window where a pair may override", () => {
    let s = revealGame("two-deck", "KH 8C QC 3D 5S 6S 9H 10H", { 1: "2H", 2: "2C 2C#1" });
    s = reveal(s);
    s = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H"] }).state;
    expect(s.phase).toBe("TRUMP_FINALIZATION");
    expectError(s, { type: "ADVANCE_KITTY_REVEAL" }, "WRONG_PHASE");
    s = run(s, { type: "DECLARE_TRUMP", seat: 2, cardIds: ["0-2C", "1-2C"] }).state;
    expect(s.round.trump?.suit).toBe("clubs");
    expect(s.phase).toBe("DEALER_BURY");
  });

  it("full reveal without a level card uses suit frequency with last-revealed tie-break", () => {
    let s = revealGame("one-deck", "AH 3C KH 8C 7D 9S");
    for (let i = 0; i < 5; i++) s = reveal(s);
    expect(s.phase).toBe("KITTY_TRUMP_REVEAL");
    s = reveal(s);
    expect(s.round.trump).toMatchObject({ source: "kitty-frequency", suit: "clubs", counts: { clubs: 2, hearts: 2, diamonds: 1, spades: 1 } });
    expect(s.phase).toBe("DEALER_BURY");
    expect(getPlayerView(s, 2).revealedKitty).toHaveLength(6);
  });

  it("a level card revealed from the kitty locks trump against hand declarations", () => {
    let s = revealGame("two-deck", "2D 8C QC 3D 5S 6S 9H 10H", { 1: "2H 2H#1" });
    s = reveal(s);
    expect(s.round.trump?.suit).toBe("diamonds");
    expectError(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H", "1-2H"] }, "WRONG_PHASE");
  });
});
