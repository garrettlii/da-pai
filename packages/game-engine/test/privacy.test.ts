import { describe, expect, it } from "vitest";
import { getPlayerView, SEATS, type GameState, type Seat } from "../src/index.js";
import { simulateMatch } from "./simulate.js";

/** Card ids that may legitimately appear in any player's view. */
function publicIds(state: GameState): Set<string> {
  const round = state.round;
  const ids = new Set<string>();
  for (const d of round.declarationHistory) d.cards.forEach((c) => ids.add(c.id));
  round.kitty.slice(0, round.kittyRevealedCount).forEach((c) => ids.add(c.id));
  for (const t of round.completedTricks) t.plays.forEach((p) => p.cards.forEach((c) => ids.add(c.id)));
  round.currentTrick?.plays.forEach((p) => p.cards.forEach((c) => ids.add(c.id)));
  round.lastThrowFailure?.attempted.forEach((c) => ids.add(c.id));
  round.result?.revealedKitty?.forEach((c) => ids.add(c.id));
  for (const r of state.roundHistory) r.revealedKitty?.forEach((c) => ids.add(c.id));
  return ids;
}

function containsId(json: string, id: string): boolean {
  return json.includes(`"id":"${id}"`);
}

function assertNoLeaks(state: GameState, seat: Seat): void {
  const view = getPlayerView(state, seat);
  const json = JSON.stringify(view);
  const visible = publicIds(state);
  const round = state.round;

  // Raw hidden structures never appear.
  for (const key of ["deck", "kitty", "hands", "dealtOrder", "rng"]) expect(Object.keys(view)).not.toContain(key);

  // Other players' hidden cards.
  for (const other of SEATS) {
    if (other === seat) continue;
    for (const card of round.hands[other]) {
      if (!visible.has(card.id)) expect(containsId(json, card.id), `seat ${seat} sees ${card.id} of seat ${other}`).toBe(false);
    }
  }
  // Future deck order and unrevealed kitty (before the dealer picks the kitty up).
  const beforePickup = ["DEALING_AND_DECLARING", "KITTY_TRUMP_REVEAL", "TRUMP_FINALIZATION"].includes(state.phase);
  if (beforePickup) {
    for (const card of round.deck.slice(round.dealtCount)) {
      if (!visible.has(card.id)) expect(containsId(json, card.id), `seat ${seat} sees undealt ${card.id}`).toBe(false);
    }
  }
  // Buried kitty: only the dealer, unless revealed by 抠底.
  if (seat !== state.dealer) {
    for (const card of round.buried) {
      if (!visible.has(card.id)) expect(containsId(json, card.id), `seat ${seat} sees buried ${card.id}`).toBe(false);
    }
    expect(view.buried).toBeNull();
  }
}

describe("hidden information", () => {
  for (const mode of ["one-deck", "two-deck"] as const) {
    it(`${mode}: no player view leaks hands, deck order, or the buried kitty`, () => {
      let checks = 0;
      simulateMatch(mode, `privacy-${mode}`, 3, {
        afterCommand: (state) => {
          for (const seat of SEATS) assertNoLeaks(state, seat);
          checks++;
        },
      });
      expect(checks).toBeGreaterThan(100);
    });
  }
});
