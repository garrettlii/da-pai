/**
 * Scoring, level advancement and role transitions (GAMERULES.md §30–35).
 *
 * - Only the attacking team (抓分方) accumulates points from tricks it wins.
 * - 抠底: if the attackers win the FINAL trick, the buried kitty's point
 *   cards count ×2 (always ×2 — no pair/tractor/throw multipliers). If the
 *   defenders win it, the kitty contributes nothing.
 * - Below baseAttackScore the defenders hold: they keep defending and gain
 *   levels from rules.defenderTiers.
 * - At baseAttackScore or more the attackers take over the defense and gain
 *   floor(score / base) - 1 levels.
 * - Levels cap at Ace; defending Ace successfully wins the match.
 */
import { totalPoints, type Card } from "./cards.js";
import type { RuleSet } from "./rules.js";
import type { Seat } from "./seats.js";

export interface KittyScore {
  kittyPoints: number;
  multiplier: number;
  bonus: number;
}

export function kittyScore(buried: readonly Card[], attackersWonFinalTrick: boolean, rules: RuleSet): KittyScore {
  const kittyPoints = totalPoints(buried);
  const multiplier = rules.kittyPointMultiplier;
  return { kittyPoints, multiplier, bonus: attackersWonFinalTrick ? kittyPoints * multiplier : 0 };
}

export interface RoundOutcome {
  /** True when the defenders keep defending next round. */
  defendersHeld: boolean;
  /** Levels gained by the team that won the round (the defenders if they held). */
  levels: number;
}

export function roundOutcome(finalAttackScore: number, rules: RuleSet): RoundOutcome {
  const base = rules.baseAttackScore;
  if (finalAttackScore >= base) return { defendersHeld: false, levels: Math.floor(finalAttackScore / base) - 1 };
  const tier = rules.defenderTiers.find((t) => finalAttackScore <= t.maxAttackScore);
  return { defendersHeld: true, levels: tier?.levels ?? 0 };
}

/**
 * Dealer rotation: if the defenders hold, the deal passes to the dealer's
 * partner; otherwise one seat counter-clockwise, onto the new defending team.
 */
export function nextDealer(dealer: Seat, defendersHeld: boolean): Seat {
  return ((dealer + (defendersHeld ? 2 : 1)) % 4) as Seat;
}
