import { describe, expect, it } from "vitest";
import { applyCommand, createPlayingState, parseCards, type GameEvent, type GameState, type Rng, type Seat } from "@shengji/game-engine";
import { botTaunt } from "../src/index.js";

const fixedRng = (value: number): Rng => ({ nextInt: (max) => Math.min(value, max - 1) });

/** Seat 1 leads K♠ (10 points); seat 2 answers with `seat2Card`; seats 3 and 0 follow low. */
function completeTrick(seat2Card: string): { state: GameState; events: GameEvent[] } {
  let state = createPlayingState({
    deckMode: "one-deck",
    trumpSuit: "hearts",
    leader: 1,
    hands: [parseCards("6S 7C"), parseCards("KS 9C"), parseCards(`${seat2Card} 8C`), parseCards("4S QC")],
  });
  let events: GameEvent[] = [];
  const plays: [Seat, string][] = [[1, "KS"], [2, seat2Card], [3, "4S"], [0, "6S"]];
  for (const [seat, card] of plays) {
    const result = applyCommand(state, { type: "PLAY_CARDS", seat, cardIds: parseCards(card).map((c) => c.id) });
    if (!result.ok) throw new Error(result.error.code);
    state = result.state;
    events = result.events;
  }
  return { state, events };
}

describe("botTaunt", () => {
  it("a bot on the winning team mocks opponents who paid points into its ruff", () => {
    const { state, events } = completeTrick("3H");
    expect(botTaunt(state, events, (s) => s === 0, fixedRng(0))).toEqual({ seat: 0, emoji: "laugh" });
    expect(botTaunt(state, events, (s) => s === 2, fixedRng(1))).toEqual({ seat: 2, emoji: "sad" });
    // 40 is under the ruff chance but over the plain chance.
    expect(botTaunt(state, events, (s) => s === 2, fixedRng(40))).not.toBeNull();
  });

  it("plain point wins taunt less often", () => {
    const { state, events } = completeTrick("AS");
    expect(botTaunt(state, events, (s) => s === 2, fixedRng(40))).toBeNull();
    expect(botTaunt(state, events, (s) => s === 2, fixedRng(0))).toEqual({ seat: 2, emoji: "laugh" });
  });

  it("never taunts for the losing team, without a bot, or on a pointless trick", () => {
    const { state, events } = completeTrick("3H");
    expect(botTaunt(state, events, (s) => s === 1 || s === 3, fixedRng(0))).toBeNull();
    expect(botTaunt(state, events, () => false, fixedRng(0))).toBeNull();
    expect(botTaunt(state, [], () => true, fixedRng(0))).toBeNull();
  });
});
