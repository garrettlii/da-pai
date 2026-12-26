/**
 * 抢庄 — stealing the first deal (house rule from the project owner).
 *
 * At the start of the match both teams are at level 2 and no dealer is fixed.
 * Whoever's declaration ends up setting trump becomes the dealer: they take the
 * kitty, bury, and lead the first trick, and their team defends. In two-deck
 * mode a pair 反主 by another player takes the deal over. If nobody declares,
 * the cards are redealt (no 翻底牌 in the first round). From round 2 on the
 * dealer rotates as usual.
 */
import { describe, expect, it } from "vitest";
import {
  arrangeDeck,
  chooseBotCommand,
  createGame,
  createSeededRng,
  getPlayerView,
  SEATS,
  type GameState,
} from "../src/index.js";
import { cs, dealCards, expectError, run } from "./helpers.js";

/** Steal round; dealing starts at North, so seat s receives its j-th card at index 4j + s. */
function stealGame(mode: "one-deck" | "two-deck", hands: Record<number, string>): GameState {
  const deck = arrangeDeck({ deckMode: mode, dealer: 0, hands: Object.fromEntries(Object.entries(hands).map(([s, t]) => [s, cs(t)])) });
  return createGame({ deckMode: mode, deck });
}

/** A deal where nobody holds a 2 in hand: every 2 sits in the kitty. */
function noTwosInHands(mode: "one-deck" | "two-deck"): GameState {
  const kitty = mode === "one-deck" ? "2S 2H 2C 2D" : "2S 2H 2C 2D 2S#1 2H#1 2C#1 2D#1";
  return createGame({ deckMode: mode, deck: arrangeDeck({ deckMode: mode, dealer: 0, kitty: cs(kitty) }) });
}

/** Plays out the rest of the round with simple legal moves. */
function finishRound(state: GameState): GameState {
  const rng = createSeededRng("finish");
  let s = state;
  for (let guard = 0; guard < 5000 && s.phase !== "ROUND_SCORING" && s.phase !== "MATCH_COMPLETE"; guard++) {
    for (const seat of SEATS) {
      const command = chooseBotCommand(getPlayerView(s, seat), rng, { declareChance: 0, throwChance: 0 });
      if (command && command.type !== "REVOLT") s = run(s, command, { rng }).state;
    }
  }
  return s;
}

describe("抢庄 — the first deal goes to whoever shows a 2", () => {
  it("a new match has no dealer yet; dealing starts at North", () => {
    const s = createGame({ deckMode: "one-deck", rng: createSeededRng("fresh") });
    expect(s.round.dealerByDeclaration).toBe(true);
    expect(s.round.dealStart).toBe(0);
    expect(getPlayerView(s, 2)).toMatchObject({ dealerByDeclaration: true, redeals: 0 });
    const dealt = run(s, { type: "DEAL_CARD" });
    expect(dealt.events).toContainEqual({ type: "CARD_DEALT", seat: 0 });
  });

  it("the first 2 shown takes the deal: that player's team defends, picks up the kitty and leads", () => {
    let s = dealCards(stealGame("one-deck", { 1: "2H" }), 2);
    const declared = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H"] });
    s = declared.state;
    expect(declared.events).toContainEqual({ type: "DEALER_CHANGED", dealer: 1, defendingTeam: "B" });
    expect(s.dealer).toBe(1);
    expect(s.defendingTeam).toBe("B");
    expect(s.levelRank).toBe("2");
    // Dealing order is unaffected by the change of dealer.
    expect(run(s, { type: "DEAL_CARD" }).events).toContainEqual({ type: "CARD_DEALT", seat: 2 });

    s = run(s, { type: "DEAL_ALL" }).state;
    expect(s.phase).toBe("DEALER_BURY");
    expect(s.round.hands[1]).toHaveLength(18);
    expect(s.round.hands[0]).toHaveLength(12);
    expectError(s, { type: "BURY_CARDS", seat: 0, cardIds: s.round.hands[0].slice(0, 6).map((c) => c.id) }, "NOT_DEALER");
    s = run(s, { type: "BURY_CARDS", seat: 1, cardIds: s.round.hands[1].slice(0, 6).map((c) => c.id) }).state;
    expect(s.round.currentTrick?.leader).toBe(1);
    expect(s.round.turn).toBe(1);
  });

  it("the partner of the stealing player defends with them", () => {
    let s = dealCards(stealGame("one-deck", { 3: "2D" }), 4);
    s = run(s, { type: "DECLARE_TRUMP", seat: 3, cardIds: ["0-2D"] }).state;
    expect(s.dealer).toBe(3);
    expect(s.defendingTeam).toBe("B");
    expect(getPlayerView(s, 1)).toMatchObject({ dealer: 3, defendingTeam: "B", attackingTeam: "A" });
  });

  it("in one-deck mode the first single is final; nobody else can steal it", () => {
    let s = dealCards(stealGame("one-deck", { 1: "2H", 2: "2S" }), 3);
    s = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H"] }).state;
    expectError(s, { type: "DECLARE_TRUMP", seat: 2, cardIds: ["0-2S"] }, "SINGLE_CANNOT_OVERRIDE_SINGLE");
    expect(s.dealer).toBe(1);
  });
});

describe("抢庄 — two decks: a pair 反主 takes the deal over", () => {
  // Seat 1: 2H at indices 1, 5. Seat 2: 2S at 2, 6. Seat 3: 2C at 3.
  const hands = { 1: "2H 2H#1", 2: "2S 2S#1", 3: "2C" };

  it("an opponent's pair override takes trump and the deal; a later pair cannot", () => {
    let s = dealCards(stealGame("two-deck", hands), 7);
    s = run(s, { type: "DECLARE_TRUMP", seat: 3, cardIds: ["0-2C"] }).state;
    expect([s.dealer, s.defendingTeam]).toEqual([3, "B"]);
    const override = run(s, { type: "DECLARE_TRUMP", seat: 2, cardIds: ["0-2S", "1-2S"] });
    s = override.state;
    expect(override.events).toContainEqual({ type: "DEALER_CHANGED", dealer: 2, defendingTeam: "A" });
    expect([s.dealer, s.defendingTeam, s.round.trump?.suit]).toEqual([2, "A", "spades"]);
    expectError(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H", "1-2H"] }, "PAIR_CANNOT_OVERRIDE_PAIR");
    s = run(s, { type: "DEAL_ALL" }).state;
    expect(s.phase).toBe("DEALER_BURY");
    expect(s.round.hands[2]).toHaveLength(33);
  });

  it("a pair override during the finalization window also takes the deal", () => {
    let s = dealCards(stealGame("two-deck", hands), 4);
    s = run(s, { type: "DECLARE_TRUMP", seat: 3, cardIds: ["0-2C"] }).state;
    s = run(s, { type: "DEAL_ALL" }).state;
    expect(s.phase).toBe("TRUMP_FINALIZATION");
    s = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H", "1-2H"] }).state;
    expect(s.phase).toBe("DEALER_BURY");
    expect([s.dealer, s.defendingTeam]).toEqual([1, "B"]);
    expect(s.round.hands[1]).toHaveLength(33);
  });

  it("reinforcing your own single into a pair keeps the deal (no second change)", () => {
    let s = dealCards(stealGame("two-deck", hands), 2);
    s = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H"] }).state;
    s = dealCards(s, 4);
    const reinforced = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H", "1-2H"] });
    expect(reinforced.events.some((e) => e.type === "DEALER_CHANGED")).toBe(false);
    expect(reinforced.state.dealer).toBe(1);
  });

  it("if nobody overrides the single, its declarer keeps the deal", () => {
    let s = dealCards(stealGame("two-deck", hands), 4);
    s = run(s, { type: "DECLARE_TRUMP", seat: 3, cardIds: ["0-2C"] }).state;
    s = run(s, { type: "DEAL_ALL" }).state;
    for (const seat of SEATS) s = run(s, { type: "PASS_DECLARATION", seat }).state;
    expect(s.phase).toBe("DEALER_BURY");
    expect(s.dealer).toBe(3);
    expect(s.round.hands[3]).toHaveLength(33);
  });
});

describe("抢庄 — nobody shows a 2: redeal instead of 翻底牌", () => {
  it("dealing ends in a last call to declare; the kitty is not revealed", () => {
    const result = run(noTwosInHands("one-deck"), { type: "DEAL_ALL" });
    expect(result.state.phase).toBe("TRUMP_FINALIZATION");
    expect(result.state.round.trump).toBeNull();
    expect(result.state.round.kittyRevealedCount).toBe(0);
    expect(result.events).toContainEqual({ type: "NO_DECLARATION_YET" });
    expect(result.events.some((e) => e.type === "KITTY_REVEAL_STARTED")).toBe(false);
  });

  it("a declaration during the last call still takes the deal", () => {
    let s = run(stealGame("one-deck", { 2: "2C" }), { type: "DEAL_ALL" }).state;
    // Seat 2 holds a 2 but nobody declared during dealing.
    expect(s.phase).toBe("TRUMP_FINALIZATION");
    s = run(s, { type: "PASS_DECLARATION", seat: 0 }).state;
    s = run(s, { type: "DECLARE_TRUMP", seat: 2, cardIds: ["0-2C"] }).state;
    expect(s.phase).toBe("DEALER_BURY");
    expect([s.dealer, s.defendingTeam, s.round.trump?.suit]).toEqual([2, "A", "clubs"]);
  });

  it("when all four pass, the cards are shuffled and dealt again", () => {
    let s = run(noTwosInHands("two-deck"), { type: "DEAL_ALL" }).state;
    const rng = createSeededRng("redeal");
    for (const seat of [0, 1, 2] as const) s = run(s, { type: "PASS_DECLARATION", seat }).state;
    const oldDeck = s.round.deck.map((c) => c.id).join();
    const redealt = run(s, { type: "PASS_DECLARATION", seat: 3 }, { rng });
    s = redealt.state;
    expect(redealt.events).toContainEqual({ type: "CARDS_REDEALT", redeals: 1 });
    expect(s.phase).toBe("DEALING_AND_DECLARING");
    expect(s.roundNumber).toBe(1);
    expect(s.round).toMatchObject({ dealtCount: 0, redeals: 1, dealerByDeclaration: true, declarationHistory: [], trump: null });
    expect(s.round.hands.every((h) => h.length === 0)).toBe(true);
    expect(s.round.deck.map((c) => c.id).join()).not.toBe(oldDeck);
    expect(s.round.deck).toHaveLength(108);
  });

  it("the server's window timeout redeals too, and a redeal needs a random source", () => {
    const s = run(noTwosInHands("one-deck"), { type: "DEAL_ALL" }).state;
    expectError(s, { type: "FINALIZE_TRUMP" }, "MISSING_RNG");
    const redealt = run(s, { type: "FINALIZE_TRUMP" }, { rng: createSeededRng("timeout") });
    expect(redealt.state.phase).toBe("DEALING_AND_DECLARING");
    expect(redealt.state.round.redeals).toBe(1);
  });
});

describe("after the first round the dealer rotates as usual", () => {
  it("round 2: the next seat deals, roles swap, declarations no longer move the deal, and 翻底牌 applies", () => {
    let s = dealCards(stealGame("one-deck", { 1: "2H" }), 2);
    s = run(s, { type: "DECLARE_TRUMP", seat: 1, cardIds: ["0-2H"] }).state;
    s = run(s, { type: "DEAL_ALL" }).state;
    s = finishRound(s);
    expect(s.phase).toBe("ROUND_SCORING");
    expect(s.round.result).toMatchObject({ dealer: 1, defendingTeam: "B", nextDealer: 2, nextDefendingTeam: "A" });

    // Round 2 is played at Team A's level. Seat 3 holds one level card; the other three are in the kitty.
    const level = s.teamLevels.A;
    const deck = arrangeDeck({ deckMode: "one-deck", dealer: 2, hands: { 3: cs(`${level}H`) }, kitty: cs(`${level}S ${level}C ${level}D`) });
    const round2 = run(s, { type: "START_NEXT_ROUND" }, { deck }).state;
    expect(round2.round.dealerByDeclaration).toBe(false);
    expect([round2.dealer, round2.defendingTeam, round2.levelRank]).toEqual([2, "A", level]);

    const declared = run(dealCards(round2, 2), { type: "DECLARE_TRUMP", seat: 3, cardIds: [`0-${level}H`] });
    expect(declared.events.some((e) => e.type === "DEALER_CHANGED")).toBe(false);
    expect([declared.state.dealer, declared.state.defendingTeam]).toEqual([2, "A"]);

    const undeclared = run(round2, { type: "DEAL_ALL" });
    expect(undeclared.state.phase).toBe("KITTY_TRUMP_REVEAL");
  });

  it("a fixed first dealer behaves like any later round", () => {
    const s = createGame({ deckMode: "one-deck", rng: createSeededRng("fixed"), firstDealer: 3 });
    expect(s.round.dealerByDeclaration).toBe(false);
    expect([s.dealer, s.defendingTeam, s.round.dealStart]).toEqual([3, "B", 3]);
  });

  it("stealing requires both teams at the same level", () => {
    expect(() => createGame({ deckMode: "one-deck", rng: createSeededRng("x"), teamLevels: { A: "5" } })).toThrow();
  });
});
