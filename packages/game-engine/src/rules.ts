/**
 * Central rule configuration. The literal-typed fields encode house rules
 * that are intentionally not configurable (see GAMERULES.md §3, §55).
 */

export type DeckMode = "one-deck" | "two-deck";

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
  /** Scoring unit: attackers advance floor(score / baseAttackScore) levels. */
  baseAttackScore: number;
  /** Defender shutout: defenders advance when the final attack score is at or below this. */
  shutoutMaxAttackScore: number;
  /** Levels the defenders gain for a shutout. */
  shutoutDefenderLevels: 2;
  /** 抠底: buried point cards always count ×2, regardless of the final trick's shape. */
  kittyPointMultiplier: 2;
  allowPairToOverrideSingleTrump: boolean;
  allowPairToOverridePairTrump: false;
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
  shutoutMaxAttackScore: 0,
  shutoutDefenderLevels: 2,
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
  shutoutMaxAttackScore: 40,
  shutoutDefenderLevels: 2,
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
