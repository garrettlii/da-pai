/**
 * Central rule configuration. The literal-typed fields encode house rules
 * that are intentionally not configurable (see GAMERULES.md §3, §55).
 */

export type DeckMode = "one-deck" | "two-deck";

export interface DefenderTier {
  maxAttackScore: number;
  levels: number;
}

export interface RuleSet {
  deckMode: DeckMode;
  deckCount: 1 | 2;
  /** This ruleset never has 无主 / no-trump. */
  allowNoTrump: false;
  allowThrows: true;
  allowPairs: boolean;
  allowTractors: boolean;
  kittySize: number;
  cardsPerPlayer: number;
  totalPoints: number;
  /**
   * Scoring unit: attackers who reach it take over the defense, and gain one
   * level per further unit (GAMERULES §32).
   */
  baseAttackScore: number;
  /**
   * Levels the defenders gain when they hold the attackers below
   * baseAttackScore, ascending by maxAttackScore: the first tier with
   * finalAttackScore <= maxAttackScore applies.
   */
  defenderTiers: readonly DefenderTier[];
  /** 抠底: buried point cards always count ×2, regardless of the final trick's shape. */
  kittyPointMultiplier: 2;
  allowPairToOverrideSingleTrump: boolean;
  allowPairToOverridePairTrump: false;
  /** 造反: a player holding at most this many points before play starts may force a redeal. */
  revoltMaxHandPoints: number;
  jokersCanDeclareTrump: false;
  noBidKittyReveal: true;
  tiedKittySuitResolution: "last-revealed";
  failedThrowPolicy: "weakest-component";
}

export const ONE_DECK_RULES: RuleSet = Object.freeze({
  deckMode: "one-deck",
  deckCount: 1,
  allowNoTrump: false,
  allowThrows: true,
  allowPairs: false,
  allowTractors: false,
  kittySize: 6,
  cardsPerPlayer: 12,
  totalPoints: 100,
  baseAttackScore: 40,
  revoltMaxHandPoints: 0,
  defenderTiers: [
    { maxAttackScore: 0, levels: 2 },
    { maxAttackScore: 35, levels: 1 },
  ],
  kittyPointMultiplier: 2,
  allowPairToOverrideSingleTrump: false,
  allowPairToOverridePairTrump: false,
  jokersCanDeclareTrump: false,
  noBidKittyReveal: true,
  tiedKittySuitResolution: "last-revealed",
  failedThrowPolicy: "weakest-component",
});

export const TWO_DECK_RULES: RuleSet = Object.freeze({
  deckMode: "two-deck",
  deckCount: 2,
  allowNoTrump: false,
  allowThrows: true,
  allowPairs: true,
  allowTractors: true,
  kittySize: 8,
  cardsPerPlayer: 25,
  totalPoints: 200,
  baseAttackScore: 80,
  revoltMaxHandPoints: 15,
  defenderTiers: [
    { maxAttackScore: 0, levels: 3 },
    { maxAttackScore: 35, levels: 2 },
    { maxAttackScore: 75, levels: 1 },
  ],
  kittyPointMultiplier: 2,
  allowPairToOverrideSingleTrump: true,
  allowPairToOverridePairTrump: false,
  jokersCanDeclareTrump: false,
  noBidKittyReveal: true,
  tiedKittySuitResolution: "last-revealed",
  failedThrowPolicy: "weakest-component",
});

export function getRuleSet(mode: DeckMode): RuleSet {
  return mode === "one-deck" ? ONE_DECK_RULES : TWO_DECK_RULES;
}
