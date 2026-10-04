/**
 * 翻底牌 — determining trump from the kitty when nobody declares
 * (GAMERULES.md §13–16).
 *
 * Kitty cards are revealed publicly one at a time. The first level card
 * revealed makes its suit trump immediately and stops the reveal. If the
 * whole kitty contains no level card, the most frequent suit among its
 * standard cards becomes trump (jokers count for nothing). Ties go to the
 * tied suit whose most recent card was revealed last.
 */
import { SUITS, type Card, type Rank, type Suit } from "./cards.js";
import { isLevelCard } from "./ranking.js";

export interface KittySuitFrequency {
  suit: Suit;
  counts: Record<Suit, number>;
  /** Suits sharing the highest count (length > 1 means the tie-breaker applied). */
  tiedSuits: Suit[];
}

/** Returns the revealed card's suit if it is a level card, else null. */
export function levelCardSuit(card: Card, levelRank: Rank): Suit | null {
  return card.kind === "standard" && isLevelCard(card, levelRank) ? card.suit : null;
}

/**
 * Suit-frequency fallback over the fully revealed kitty, in reveal order.
 * Throws if the kitty has no standard card (impossible with real kitty sizes).
 */
export function resolveKittySuitByFrequency(revealedInOrder: readonly Card[]): KittySuitFrequency {
  const counts: Record<Suit, number> = { clubs: 0, diamonds: 0, hearts: 0, spades: 0 };
  const lastSeen: Record<Suit, number> = { clubs: -1, diamonds: -1, hearts: -1, spades: -1 };
  revealedInOrder.forEach((card, index) => {
    if (card.kind !== "standard") return;
    counts[card.suit]++;
    lastSeen[card.suit] = index;
  });
  const max = Math.max(...SUITS.map((s) => counts[s]));
  if (max === 0) throw new Error("Kitty contains no standard cards");
  const tiedSuits = SUITS.filter((s) => counts[s] === max);
  const suit = tiedSuits.reduce((best, s) => (lastSeen[s] > lastSeen[best] ? s : best));
  return { suit, counts, tiedSuits };
}
