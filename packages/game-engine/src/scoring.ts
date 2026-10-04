/**
 * Scoring, level advancement and role transitions (GAMERULES.md §30–35).
 *
 * - Only the attacking team (抓分方) accumulates points from tricks it wins.
 * - 抠底: if the attackers win the FINAL trick, the buried kitty's point
 *   cards count ×2 (always ×2 — no pair/tractor/throw multipliers). If the
 *   defenders win it, the kitty contributes nothing.
 * - Attackers advance floor(finalScore / baseAttackScore) levels.
 * - Defender shutout: defenders advance 2 levels when the final attack score
 *   is at most shutoutMaxAttackScore (0 with one deck, 40 with two). Any
 *   other score gives the defenders nothing.
 * - Roles swap after EVERY round: attackers become the next defenders.
 * - Advancing past Ace wins the match, for either team.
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

export function levelsAdvanced(finalAttackScore: number, baseAttackScore: number): number {
  return Math.floor(finalAttackScore / baseAttackScore);
}

export function defenderLevelsAdvanced(finalAttackScore: number, rules: RuleSet): number {
  return finalAttackScore <= rules.shutoutMaxAttackScore ? rules.shutoutDefenderLevels : 0;
}

/**
 * Dealer rotation: one seat counter-clockwise, which always lands on the
 * other partnership (the new defending team).
 */
export function nextDealer(dealer: Seat): Seat {
  return ((dealer + 1) % 4) as Seat;
}
