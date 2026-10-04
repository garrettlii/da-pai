import { describe, expect, it } from "vitest";
import {
  advanceLevel,
  createPlayingState,
  createSeededRng,
  defenderLevelsAdvanced,
  kittyScore,
  levelsAdvanced,
  nextDealer,
  ONE_DECK_RULES,
  otherTeam,
  SEATS,
  teamOf,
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

describe("level advancement = floor(score / base)", () => {
  it("one deck (base 40)", () => {
    const table: [number, number][] = [
      [0, 0],
      [35, 0],
      [40, 1],
      [75, 1],
      [80, 2],
      [115, 2],
      [120, 3],
    ];
    for (const [score, levels] of table) expect(levelsAdvanced(score, ONE_DECK_RULES.baseAttackScore)).toBe(levels);
  });

  it("two decks (base 80)", () => {
    const table: [number, number][] = [
      [75, 0],
      [80, 1],
      [155, 1],
      [160, 2],
      [235, 2],
      [240, 3],
    ];
    for (const [score, levels] of table) expect(levelsAdvanced(score, TWO_DECK_RULES.baseAttackScore)).toBe(levels);
  });

  it("equals Math.floor(score / base) for every multiple of 5", () => {
    for (const base of [40, 80]) {
      for (let score = 0; score <= 400; score += 5) expect(levelsAdvanced(score, base)).toBe(Math.floor(score / base));
    }
  });
});

describe("defender shutout: +2 at 0 points (one deck) or at most 40 (two decks)", () => {
  it("one deck: only a score of exactly 0", () => {
    const table: [number, number][] = [
      [0, 2],
      [5, 0],
      [35, 0],
      [40, 0],
    ];
    for (const [score, levels] of table) expect(defenderLevelsAdvanced(score, ONE_DECK_RULES)).toBe(levels);
  });

  it("two decks: 40 or less", () => {
    const table: [number, number][] = [
      [0, 2],
      [5, 2],
      [40, 2],
      [45, 0],
      [75, 0],
      [80, 0],
    ];
    for (const [score, levels] of table) expect(defenderLevelsAdvanced(score, TWO_DECK_RULES)).toBe(levels);
  });

  it("never advances both teams in the same round", () => {
    for (const rules of [ONE_DECK_RULES, TWO_DECK_RULES]) {
      for (let score = 0; score <= 400; score += 5) {
        expect(levelsAdvanced(score, rules.baseAttackScore) > 0 && defenderLevelsAdvanced(score, rules) > 0).toBe(false);
      }
    }
  });
});

describe("match victory requires passing Ace", () => {
  // GAMERULES §35 lists "Q + 2 → match victory", but Q + 2 lands exactly on A,
  // which contradicts "reaching Ace alone does not end the match" (K + 1 → A).
  // We follow the stated principle: only advancing PAST Ace wins.
  it("K + 1 → A continues; A + 1 wins; Q + 2 reaches A; Q + 3 and K + 2 win", () => {
    expect(advanceLevel("K", 1)).toMatchObject({ to: "A", passedAce: false });
    expect(advanceLevel("A", 1)).toMatchObject({ passedAce: true });
    expect(advanceLevel("Q", 2)).toMatchObject({ to: "A", passedAce: false });
    expect(advanceLevel("Q", 3)).toMatchObject({ passedAce: true });
    expect(advanceLevel("K", 2)).toMatchObject({ passedAce: true });
    expect(advanceLevel("5", 2)).toMatchObject({ to: "7", passedAce: false });
    expect(advanceLevel("A", 0)).toMatchObject({ to: "A", passedAce: false });
  });
});

describe("dealer rotation", () => {
  it("moves counter-clockwise to the other partnership", () => {
    expect(SEATS.map(nextDealer)).toEqual([1, 2, 3, 0]);
    for (const seat of SEATS) expect(teamOf(nextDealer(seat))).toBe(otherTeam(teamOf(seat)));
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

  it("attackers win the last trick → kitty points ×2 added (85 → +2 levels)", () => {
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
      levelsGained: 2,
      attackingTeam: "B",
      attackingLevelBefore: "2",
      attackingLevelAfter: "4",
    });
    expect(r.revealedKitty?.map((c) => c.id).sort()).toEqual(ids("KD 10D 5D 3C 4C 6C").sort());
    expect(s.teamLevels.B).toBe("4");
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
    expect(r.levelsGained).toBe(1);
  });
});

describe("role switch after every round", () => {
  function finishRound(attackerPoints: number, opts: Partial<FinalTrickOptions> = {}): GameState {
    // Defender North wins the last trick (no kitty bonus), so the score is exactly attackerPoints.
    const s0 = finalTrick({ deckMode: "one-deck", hands: ["AH", "3H", "4H", "6H"], buried: "3C 4C 6C 7C 8C 9C", attackerPoints, ...opts });
    return playTrick(s0, ["AH", "3H", "4H", "6H"]);
  }

  function nextRound(s: GameState): GameState {
    return run(s, { type: "START_NEXT_ROUND" }, { rng: createSeededRng("next") }).state;
  }

  it("attackers below threshold: no level change, but they still become defenders", () => {
    const s = nextRound(finishRound(35));
    expect(s.teamLevels).toEqual({ A: "2", B: "2" });
    expect(s.defendingTeam).toBe("B");
    expect(s.dealer).toBe(1);
    expect(s.levelRank).toBe("2");
    expect(s.phase).toBe("DEALING_AND_DECLARING");
    expect(s.roundNumber).toBe(2);
  });

  it("attackers hit the threshold: +1, then defend at the new level", () => {
    const s = nextRound(finishRound(40, { teamLevels: { A: "6", B: "4" } }));
    expect(s.teamLevels).toEqual({ A: "6", B: "5" });
    expect(s.defendingTeam).toBe("B");
    expect(s.levelRank).toBe("5");
  });

  it("attackers skip a level: 5 → 7 at 80 in one-deck", () => {
    const s = nextRound(finishRound(80, { teamLevels: { B: "5" } }));
    expect(s.teamLevels.B).toBe("7");
    expect(s.defendingTeam).toBe("B");
    expect(s.levelRank).toBe("7");
  });

  /** Two-deck version of finishRound: defender North wins the last trick, so the score is exactly attackerPoints. */
  function finishTwoDeckRound(attackerPoints: number, opts: Partial<FinalTrickOptions> = {}): GameState {
    const s0 = finalTrick({ deckMode: "two-deck", hands: ["AH", "3H", "4H", "6H"], buried: "3C 4C 6C 7C 8C 9C 3D 4D", attackerPoints, ...opts });
    return playTrick(s0, ["AH", "3H", "4H", "6H"]);
  }

  it("one-deck shutout: defenders +2, and roles still swap", () => {
    const s = finishRound(0, { teamLevels: { A: "9", B: "3" } });
    expect(s.teamLevels).toEqual({ A: "J", B: "3" });
    expect(s.round.result).toMatchObject({
      levelsGained: 0,
      defenderLevelsGained: 2,
      defendingTeam: "A",
      defendingLevelBefore: "9",
      defendingLevelAfter: "J",
      shutoutMaxAttackScore: 0,
      passedAce: false,
      matchWinner: null,
    });
    const next = nextRound(s);
    expect(next.defendingTeam).toBe("B");
    expect(next.levelRank).toBe("3");
  });

  it("one deck: 5 points is not a shutout", () => {
    const s = finishRound(5, { teamLevels: { A: "9", B: "3" } });
    expect(s.teamLevels).toEqual({ A: "9", B: "3" });
    expect(s.round.result?.defenderLevelsGained).toBe(0);
  });

  it("two-deck shutout: attackers held to 40 → defenders +2", () => {
    const s = finishTwoDeckRound(40, { teamLevels: { A: "5", B: "3" } });
    expect(s.teamLevels).toEqual({ A: "7", B: "3" });
    expect(s.round.result).toMatchObject({ defenderLevelsGained: 2, shutoutMaxAttackScore: 40 });
  });

  it("two decks: 45 is neither a shutout nor an attacker level", () => {
    const s = finishTwoDeckRound(45, { teamLevels: { A: "5", B: "3" } });
    expect(s.teamLevels).toEqual({ A: "5", B: "3" });
    expect(s.round.result).toMatchObject({ levelsGained: 0, defenderLevelsGained: 0 });
  });

  it("the shutout is judged on the final score after the doubled kitty", () => {
    // Attackers take the last trick: 35 captured + 5♣ buried ×2 = 45 > 40.
    const s0 = finalTrick({ deckMode: "two-deck", hands: ["3H", "AH", "4H", "6H"], buried: "5C 3C 4C 6C 7C 8C 9C 3D", attackerPoints: 35 });
    const r = playTrick(s0, ["3H", "AH", "4H", "6H"]).round.result!;
    expect(r.finalAttackScore).toBe(45);
    expect(r.defenderLevelsGained).toBe(0);
  });

  it("a defender shutout that passes Ace wins the match", () => {
    const s = finishRound(0, { teamLevels: { A: "K", B: "3" } });
    expect(s.phase).toBe("MATCH_COMPLETE");
    expect(s.matchWinner).toBe("A");
    expect(s.round.result).toMatchObject({ passedAce: true, matchWinner: "A", defendingLevelAfter: "A" });
  });

  it("a defender shutout that lands on Ace continues the match", () => {
    const s = finishRound(0, { teamLevels: { A: "Q", B: "3" } });
    expect(s.phase).toBe("ROUND_SCORING");
    expect(s.teamLevels.A).toBe("A");
  });

  it("requires a random source (or preset deck) for the next round", () => {
    expectError(finishRound(0), { type: "START_NEXT_ROUND" }, "MISSING_RNG");
  });

  it("passing Ace ends the match", () => {
    const s = finishRound(40, { teamLevels: { B: "A" } });
    expect(s.phase).toBe("MATCH_COMPLETE");
    expect(s.matchWinner).toBe("B");
    expect(s.round.result?.passedAce).toBe(true);
    expectError(s, { type: "START_NEXT_ROUND" }, "WRONG_PHASE");
  });

  it("reaching Ace does not end the match", () => {
    const s = finishRound(40, { teamLevels: { B: "K" } });
    expect(s.phase).toBe("ROUND_SCORING");
    expect(s.teamLevels.B).toBe("A");
  });

  it("skipping past Ace wins: K + 2 (80 points in one-deck)", () => {
    expect(finishRound(80, { teamLevels: { B: "K" } }).matchWinner).toBe("B");
  });
});
