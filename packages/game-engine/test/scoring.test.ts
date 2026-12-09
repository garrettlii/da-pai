import { describe, expect, it } from "vitest";
import {
  advanceLevel,
  createPlayingState,
  createSeededRng,
  kittyScore,
  nextDealer,
  ONE_DECK_RULES,
  roundOutcome,
  SEATS,
  TWO_DECK_RULES,
  type GameState,
  type Rank,
  type Seat,
} from "../src/index.js";
import { cs, expectError, ids, run } from "./helpers.js";

/** Plays one full trick: `plays[i]` is played by the i-th seat in turn order. */
function playTrick(state: GameState, plays: string[]): GameState {
  let s = state;
  for (const cards of plays) {
    const seat = s.round.turn as Seat;
    s = run(s, { type: "PLAY_CARDS", seat, cardIds: ids(cards) }).state;
  }
  return s;
}

interface FinalTrickOptions {
  deckMode: "one-deck" | "two-deck";
  hands: [string, string, string, string];
  buried: string;
  attackerPoints: number;
  leader?: Seat;
  teamLevels?: { A?: Rank; B?: Rank };
}

/** Dealer North → Team A defends at level 2 (spades trump), Team B attacks. */
function finalTrick(o: FinalTrickOptions): GameState {
  return createPlayingState({
    deckMode: o.deckMode,
    trumpSuit: "spades",
    hands: o.hands.map(cs) as never,
    buried: cs(o.buried),
    attackerPoints: o.attackerPoints,
    dealer: 0,
    leader: o.leader ?? 0,
    teamLevels: o.teamLevels,
  });
}

describe("round outcome ladder (GAMERULES §32)", () => {
  it("one deck (base 40): 0 → def +2, 5–35 → def +1, 40 → take over, +1 per further 40", () => {
    const table: [number, boolean, number][] = [
      [0, true, 2],
      [5, true, 1],
      [35, true, 1],
      [40, false, 0],
      [75, false, 0],
      [80, false, 1],
      [115, false, 1],
      [120, false, 2],
    ];
    for (const [score, defendersHeld, levels] of table) expect(roundOutcome(score, ONE_DECK_RULES)).toEqual({ defendersHeld, levels });
  });

  it("two decks (base 80): 0 → def +3, 5–35 → def +2, 40–75 → def +1, 80 → take over, +1 per further 80", () => {
    const table: [number, boolean, number][] = [
      [0, true, 3],
      [5, true, 2],
      [35, true, 2],
      [40, true, 1],
      [75, true, 1],
      [80, false, 0],
      [155, false, 0],
      [160, false, 1],
      [240, false, 2],
    ];
    for (const [score, defendersHeld, levels] of table) expect(roundOutcome(score, TWO_DECK_RULES)).toEqual({ defendersHeld, levels });
  });

  it("every score below the base gives the defenders at least +1", () => {
    for (const rules of [ONE_DECK_RULES, TWO_DECK_RULES]) {
      for (let score = 0; score < rules.baseAttackScore; score += 5) expect(roundOutcome(score, rules).levels).toBeGreaterThan(0);
    }
  });
});

describe("levels cap at Ace", () => {
  it("never goes past A", () => {
    expect(advanceLevel("K", 1).to).toBe("A");
    expect(advanceLevel("Q", 3).to).toBe("A");
    expect(advanceLevel("A", 2).to).toBe("A");
    expect(advanceLevel("5", 2).to).toBe("7");
  });
});

describe("dealer rotation", () => {
  it("defenders hold → dealer's partner; attackers take over → next seat", () => {
    expect(SEATS.map((s) => nextDealer(s, true))).toEqual([2, 3, 0, 1]);
    expect(SEATS.map((s) => nextDealer(s, false))).toEqual([1, 2, 3, 0]);
  });
});

describe("抠底 — final-trick kitty scoring", () => {
  it("kitty points are doubled only when attackers win the final trick", () => {
    const kitty = cs("KD 10D 5D 3C 4C 6C");
    expect(kittyScore(kitty, true, ONE_DECK_RULES)).toEqual({ kittyPoints: 25, multiplier: 2, bonus: 50 });
    expect(kittyScore(kitty, false, ONE_DECK_RULES).bonus).toBe(0);
  });

  it("defenders win the last trick → kitty bonus 0 and the kitty stays hidden", () => {
    const s0 = finalTrick({ deckMode: "one-deck", hands: ["AH", "3H", "4H", "5H"], buried: "KD 10D 5D 3C 4C 6C", attackerPoints: 30 });
    const s = playTrick(s0, ["AH", "3H", "4H", "5H"]);
    const r = s.round.result!;
    expect(r.attackersWonFinalTrick).toBe(false);
    expect(r.kittyBonus).toBe(0);
    expect(r.revealedKitty).toBeNull();
    expect(r.kittyPoints).toBeNull();
    expect(r.finalAttackScore).toBe(30);
    expect(r.levelsGained).toBe(0);
  });

  it("attackers win the last trick → kitty points ×2 added (85 → take over, +1)", () => {
    const s0 = finalTrick({ deckMode: "one-deck", hands: ["3H", "AH", "4H", "5H"], buried: "KD 10D 5D 3C 4C 6C", attackerPoints: 30 });
    const s = playTrick(s0, ["3H", "AH", "4H", "5H"]);
    const r = s.round.result!;
    expect(r).toMatchObject({
      attackersWonFinalTrick: true,
      capturedPoints: 35,
      kittyPoints: 25,
      kittyMultiplier: 2,
      kittyBonus: 50,
      finalAttackScore: 85,
      threshold: 40,
      defendersHeld: false,
      levelsGained: 1,
      attackingTeam: "B",
      attackingLevelBefore: "2",
      attackingLevelAfter: "3",
    });
    expect(r.revealedKitty?.map((c) => c.id).sort()).toEqual(ids("KD 10D 5D 3C 4C 6C").sort());
    expect(s.teamLevels.B).toBe("3");
    expect(s.phase).toBe("ROUND_SCORING");
  });

  const buried2 = "KD KD#1 10D 5D 3C 4C 6C 7C"; // 35 points

  it("pair final trick: still exactly ×2", () => {
    const s0 = finalTrick({ deckMode: "two-deck", hands: ["3H 3H#1", "AH AH#1", "4H 6H", "7H 8H"], buried: buried2, attackerPoints: 0 });
    const r = playTrick(s0, ["3H 3H#1", "AH AH#1", "4H 6H", "7H 8H"]).round.result!;
    expect(r.attackersWonFinalTrick).toBe(true);
    expect(r.kittyBonus).toBe(70);
  });

  it("tractor final trick: still exactly ×2", () => {
    const s0 = finalTrick({
      deckMode: "two-deck",
      hands: ["3H 3H#1 4H 4H#1", "AH AH#1 KH KH#1", "5H 6H 7H 8H", "9H 10H JH QH"],
      buried: buried2,
      attackerPoints: 0,
    });
    const r = playTrick(s0, ["3H 3H#1 4H 4H#1", "AH AH#1 KH KH#1", "5H 6H 7H 8H", "9H 10H JH QH"]).round.result!;
    expect(r.attackersWonFinalTrick).toBe(true);
    expect(r.kittyBonus).toBe(70);
  });

  it("throw final trick: still exactly ×2", () => {
    const s0 = finalTrick({
      deckMode: "two-deck",
      hands: ["3H 4H 5H", "AH KH KH#1", "6H 7H 8H", "AH#1 9H 10H"],
      buried: buried2,
      attackerPoints: 0,
      leader: 1,
    });
    const s = playTrick(s0, ["AH KH KH#1", "6H 7H 8H", "AH#1 9H 10H", "3H 4H 5H"]);
    const r = s.round.result!;
    expect(r.finalTrickWinner).toBe(1);
    expect(r.capturedPoints).toBe(35);
    expect(r.kittyBonus).toBe(70);
    expect(r.finalAttackScore).toBe(105);
    expect(r).toMatchObject({ defendersHeld: false, levelsGained: 0 });
  });
});

describe("role transitions (GAMERULES §33)", () => {
  function finishRound(attackerPoints: number, opts: Partial<FinalTrickOptions> = {}): GameState {
    // Defender North wins the last trick (no kitty bonus), so the score is exactly attackerPoints.
    const s0 = finalTrick({ deckMode: "one-deck", hands: ["AH", "3H", "4H", "6H"], buried: "3C 4C 6C 7C 8C 9C", attackerPoints, ...opts });
    return playTrick(s0, ["AH", "3H", "4H", "6H"]);
  }

  /** Two-deck version of finishRound. */
  function finishTwoDeckRound(attackerPoints: number, opts: Partial<FinalTrickOptions> = {}): GameState {
    const s0 = finalTrick({ deckMode: "two-deck", hands: ["AH", "3H", "4H", "6H"], buried: "3C 4C 6C 7C 8C 9C 3D 4D", attackerPoints, ...opts });
    return playTrick(s0, ["AH", "3H", "4H", "6H"]);
  }

  function nextRound(s: GameState): GameState {
    return run(s, { type: "START_NEXT_ROUND" }, { rng: createSeededRng("next") }).state;
  }

  it("defenders hold (35 in one deck): +1, keep defending, dealer passes to partner", () => {
    const s = nextRound(finishRound(35));
    expect(s.teamLevels).toEqual({ A: "3", B: "2" });
    expect(s.defendingTeam).toBe("A");
    expect(s.dealer).toBe(2);
    expect(s.levelRank).toBe("3");
    expect(s.phase).toBe("DEALING_AND_DECLARING");
    expect(s.roundNumber).toBe(2);
  });

  it("one-deck shutout: defenders +2", () => {
    const s = finishRound(0, { teamLevels: { A: "9", B: "3" } });
    expect(s.teamLevels).toEqual({ A: "J", B: "3" });
    expect(s.round.result).toMatchObject({ defendersHeld: true, defenderLevelsGained: 2, levelsGained: 0, nextDefendingTeam: "A", matchWinner: null });
  });

  it("attackers reach 40: take over at the same level, dealer moves to next seat", () => {
    const s = nextRound(finishRound(40, { teamLevels: { A: "6", B: "4" } }));
    expect(s.teamLevels).toEqual({ A: "6", B: "4" });
    expect(s.defendingTeam).toBe("B");
    expect(s.dealer).toBe(1);
    expect(s.levelRank).toBe("4");
  });

  it("attackers reach 80 in one deck: take over and +1", () => {
    const s = nextRound(finishRound(80, { teamLevels: { B: "5" } }));
    expect(s.teamLevels.B).toBe("6");
    expect(s.defendingTeam).toBe("B");
    expect(s.levelRank).toBe("6");
  });

  it("two decks: 0 → +3, 40 → +1, 80 → take over", () => {
    expect(finishTwoDeckRound(0, { teamLevels: { A: "5" } }).teamLevels.A).toBe("8");
    expect(finishTwoDeckRound(40, { teamLevels: { A: "5" } }).teamLevels.A).toBe("6");
    const s = finishTwoDeckRound(80, { teamLevels: { A: "5", B: "3" } });
    expect(s.teamLevels).toEqual({ A: "5", B: "3" });
    expect(s.round.result).toMatchObject({ defendersHeld: false, nextDefendingTeam: "B", nextDealer: 1 });
  });

  it("the outcome is judged on the final score after the doubled kitty", () => {
    // Attackers take the last trick: 35 captured + 5♣ buried ×2 = 45 → two-deck defenders +1, not +2.
    const s0 = finalTrick({ deckMode: "two-deck", hands: ["3H", "AH", "4H", "6H"], buried: "5C 3C 4C 6C 7C 8C 9C 3D", attackerPoints: 35 });
    const r = playTrick(s0, ["3H", "AH", "4H", "6H"]).round.result!;
    expect(r.finalAttackScore).toBe(45);
    expect(r.defenderLevelsGained).toBe(1);
  });

  it("requires a random source (or preset deck) for the next round", () => {
    expectError(finishRound(0), { type: "START_NEXT_ROUND" }, "MISSING_RNG");
  });

  it("defending Ace successfully wins the match", () => {
    const s = finishRound(35, { teamLevels: { A: "A" } });
    expect(s.phase).toBe("MATCH_COMPLETE");
    expect(s.matchWinner).toBe("A");
    expectError(s, { type: "START_NEXT_ROUND" }, "WRONG_PHASE");
  });

  it("defenders reaching Ace (even with levels to spare) must still defend it", () => {
    const s = finishRound(0, { teamLevels: { A: "K" } });
    expect(s.phase).toBe("ROUND_SCORING");
    expect(s.teamLevels.A).toBe("A");
  });

  it("attackers cannot win by scoring: they cap at Ace and defend next", () => {
    const s = finishRound(120, { teamLevels: { B: "K" } });
    expect(s.phase).toBe("ROUND_SCORING");
    expect(s.teamLevels.B).toBe("A");
    expect(s.round.result?.nextDefendingTeam).toBe("B");
  });

  it("losing the defense at Ace: attackers take over, the Ace team stays at A", () => {
    const s = finishRound(40, { teamLevels: { A: "A", B: "4" } });
    expect(s.matchWinner).toBeNull();
    expect(s.teamLevels).toEqual({ A: "A", B: "4" });
  });
});
