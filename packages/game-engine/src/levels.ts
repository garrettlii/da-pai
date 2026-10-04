import { RANKS, type Rank } from "./cards.js";

/** Team levels run 2 → A. Both teams start at 2. */
export const LEVELS: readonly Rank[] = RANKS;
export const STARTING_LEVEL: Rank = "2";

export interface LevelAdvance {
  from: Rank;
  /** Level after advancing; stays "A" when the team passes Ace. */
  to: Rank;
  levelsGained: number;
  /** True when advancement goes beyond Ace, which wins the match. */
  passedAce: boolean;
}

/**
 * Advances a team level. Reaching Ace does not win; only going past it does
 * (A + 1 → win, Q + 2 → win, K + 1 → A).
 */
export function advanceLevel(from: Rank, levelsGained: number): LevelAdvance {
  const index = LEVELS.indexOf(from) + levelsGained;
  const last = LEVELS.length - 1;
  if (index > last) return { from, to: "A", levelsGained, passedAce: true };
  return { from, to: LEVELS[index] as Rank, levelsGained, passedAce: false };
}
