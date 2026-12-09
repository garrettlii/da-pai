import { RANKS, type Rank } from "./cards.js";

/** Team levels run 2 → A. Both teams start at 2. */
export const LEVELS: readonly Rank[] = RANKS;
export const STARTING_LEVEL: Rank = "2";

export interface LevelAdvance {
  from: Rank;
  /** Level after advancing, capped at "A": a team must defend Ace to win (GAMERULES §35). */
  to: Rank;
  levelsGained: number;
}

export function advanceLevel(from: Rank, levelsGained: number): LevelAdvance {
  const index = Math.min(LEVELS.indexOf(from) + levelsGained, LEVELS.length - 1);
  return { from, to: LEVELS[index] as Rank, levelsGained };
}
