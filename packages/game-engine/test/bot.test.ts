import { describe, expect, it } from "vitest";
import {
  chooseBotCommand,
  createPlayingState,
  getDeclarationOptions,
  getPlayerView,
  leadCandidates,
  sortByDiscardPreference,
  suggestFollow,
  analyzeLead,
  teamOf,
  viewTrumpContext,
  type PlayerCommand,
  type PlayerGameView,
  type Rng,
} from "../src/index.js";
import { cs, ids, run } from "./helpers.js";
import { simulateMatch } from "./simulate.js";

/** The previous strategy-free bot: random legal moves. Baseline for the benchmark. */
function randomBot(view: PlayerGameView, rng: Rng): PlayerCommand | null {
  const seat = view.seat;
  const ctx = viewTrumpContext(view);
  switch (view.phase) {
    case "DEALING_AND_DECLARING":
    case "KITTY_TRUMP_REVEAL":
    case "TRUMP_FINALIZATION": {
      const choices = getDeclarationOptions(view.hand, view.declaration, view.declareRank, view.rules);
      const lastCall = view.phase === "TRUMP_FINALIZATION" && view.trump === null;
      if (choices.length > 0 && (lastCall || rng.nextInt(100) < 35)) {
        return { type: "DECLARE_TRUMP", seat, cardIds: (choices[rng.nextInt(choices.length)]?.cards ?? []).map((c) => c.id) };
      }
      if (view.phase === "TRUMP_FINALIZATION" && !view.finalizationPasses.includes(seat)) return { type: "PASS_DECLARATION", seat };
      return null;
    }
    case "DEALER_BURY":
      if (seat !== view.dealer) return null;
      return { type: "BURY_CARDS", seat, cardIds: sortByDiscardPreference(view.hand, ctx).slice(0, view.rules.kittySize).map((c) => c.id) };
    case "PLAYING": {
      if (view.turn !== seat || !view.currentTrick) return null;
      const leadPlay = view.currentTrick.plays[0];
      if (!leadPlay) {
        const { tractors, pairs, singles } = leadCandidates(view.hand, ctx, view.rules);
        const pool = [...tractors, ...pairs, ...singles];
        return { type: "PLAY_CARDS", seat, cardIds: (pool[rng.nextInt(pool.length)] ?? []).map((c) => c.id) };
      }
      const analysis = analyzeLead(leadPlay.cards, ctx, view.rules);
      if (!analysis.ok) return null;
      const cards = suggestFollow(view.hand, analysis.lead, ctx, view.rules, { preferRuff: rng.nextInt(2) === 0 });
      return { type: "PLAY_CARDS", seat, cardIds: cards.map((c) => c.id) };
    }
    default:
      return null;
  }
}

describe("heuristic bot", () => {
  for (const mode of ["one-deck", "two-deck"] as const) {
    it(`${mode}: scores more as attackers than the random bot does`, () => {
      const smartTeam = teamOf(0);
      const scores = { smart: [] as number[], random: [] as number[] };
      for (let i = 0; i < 10; i++) {
        const { state } = simulateMatch(mode, `bench-${mode}-${i}`, 6, {
          chooseCommand: (view, rng) => (teamOf(view.seat) === smartTeam ? chooseBotCommand(view, rng) : randomBot(view, rng)),
        });
        for (const r of state.roundHistory) (r.attackingTeam === smartTeam ? scores.smart : scores.random).push(r.finalAttackScore);
      }
      const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
      expect(scores.smart.length).toBeGreaterThan(0);
      expect(scores.random.length).toBeGreaterThan(0);
      expect(avg(scores.smart)).toBeGreaterThan(avg(scores.random));
    });
  }

  it("feeds points to a partner who is sure to win the trick", () => {
    let state = createPlayingState({
      deckMode: "one-deck",
      trumpSuit: "hearts",
      leader: 1,
      hands: [cs("KS 6S 7C 8D"), cs("3S 9C 9D 9H"), cs("AS JC JD JH"), cs("4S QC QD QH")],
    });
    state = run(state, { type: "PLAY_CARDS", seat: 1, cardIds: ids("3S") }).state;
    state = run(state, { type: "PLAY_CARDS", seat: 2, cardIds: ids("AS") }).state;
    state = run(state, { type: "PLAY_CARDS", seat: 3, cardIds: ids("4S") }).state;
    const command = chooseBotCommand(getPlayerView(state, 0), { nextInt: () => 0 } as unknown as Rng);
    expect(command).toEqual({ type: "PLAY_CARDS", seat: 0, cardIds: ids("KS") });
  });

  it("throws side-suit cards nobody unseen can beat", () => {
    const state = createPlayingState({
      deckMode: "one-deck",
      trumpSuit: "hearts",
      leader: 0,
      hands: [cs("AS KS 3C 4D"), cs("3S 9C 9D 9H"), cs("5S JC JD JH"), cs("4S QC QD QH")],
    });
    const command = chooseBotCommand(getPlayerView(state, 0), { nextInt: () => 0 } as unknown as Rng);
    expect(command?.type).toBe("PLAY_CARDS");
    expect(new Set(command?.type === "PLAY_CARDS" ? command.cardIds : [])).toEqual(new Set(ids("AS KS")));
    expect(run(state, command as PlayerCommand).state.round.lastThrowFailure).toBeNull();
  });
});
