import { describe, expect, it } from "vitest";
import { isSuit, roundOutcome, totalPoints, type GameState } from "../src/index.js";
import { allCardLocations, simulateMatch } from "./simulate.js";

function checkInvariants(state: GameState): void {
  const deckSize = state.rules.deckCount * 54;
  const cards = allCardLocations(state);
  expect(cards).toHaveLength(deckSize);
  expect(new Set(cards.map((c) => c.id)).size).toBe(deckSize);

  const round = state.round;
  const afterPickup = !["DEALING_AND_DECLARING", "KITTY_TRUMP_REVEAL", "TRUMP_FINALIZATION"].includes(state.phase);
  if (afterPickup) expect(isSuit(round.trump?.suit)).toBe(true); // never no-trump
  if (state.phase === "PLAYING" && round.currentTrick?.plays.length === 0) {
    const sizes = new Set(round.hands.map((h) => h.length));
    expect(sizes.size).toBe(1);
  }
  const attackerTrickPoints = round.completedTricks.filter((t) => t.attackersWon).reduce((sum, t) => sum + t.points, 0);
  expect(round.attackerPoints).toBe(attackerTrickPoints);
}

function checkRoundTotals(state: GameState): void {
  const round = state.round;
  if (!round.result) return;
  const trickPoints = round.completedTricks.reduce((sum, t) => sum + t.points, 0);
  expect(trickPoints + totalPoints(round.buried)).toBe(state.rules.totalPoints);
  const r = round.result;
  expect(r.finalAttackScore).toBe(r.capturedPoints + r.kittyBonus);
  const outcome = roundOutcome(r.finalAttackScore, state.rules);
  expect(r.defendersHeld).toBe(outcome.defendersHeld);
  expect(outcome.defendersHeld ? r.defenderLevelsGained : r.levelsGained).toBe(outcome.levels);
  expect(r.kittyBonus).toBe(r.attackersWonFinalTrick ? totalPoints(round.buried) * 2 : 0);
}

describe("bot-driven full matches", () => {
  for (const mode of ["one-deck", "two-deck"] as const) {
    it(`${mode}: bots only make legal moves and invariants hold`, () => {
      let totalRounds = 0;
      for (let i = 0; i < (mode === "one-deck" ? 12 : 6); i++) {
        const { rounds } = simulateMatch(mode, `${mode}-${i}`, 8, {
          afterCommand: (state) => {
            checkInvariants(state);
            checkRoundTotals(state);
          },
        });
        totalRounds += rounds;
      }
      expect(totalRounds).toBeGreaterThan(0);
    });
  }

  it("a long one-deck match can run to completion", () => {
    const { state } = simulateMatch("one-deck", "complete-match", 500);
    expect(state.phase).toBe("MATCH_COMPLETE");
    expect(state.matchWinner).not.toBeNull();
  });
});
