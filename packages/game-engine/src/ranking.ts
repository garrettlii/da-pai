/**
 * Card ranking and effective suits. This is the ONLY place where card order
 * is defined; every other module derives order from {@link getCardStrength}.
 *
 * Example (level 7, trump clubs), trump ladder from highest:
 *   big joker > small joker > 7♣ > 7♠ = 7♥ = 7♦ > A♣ > K♣ > … > 8♣ > 6♣ > … > 2♣
 * The ordinary 7 position disappears from every suit: in hearts, 8♥ and 6♥
 * are adjacent.
 *
 * Strength values are consecutive integers along each effective suit's
 * ladder, so "adjacent" (for tractors) simply means "strength differs by 1".
 * Off-suit level cards share one strength value, which is why 7♠7♠ and 7♥7♥
 * are never adjacent to each other.
 */
import { RANKS, SUITS, type Card, type Rank, type Suit, faceKey, standardCard, jokerCard } from "./cards.js";

export type EffectiveSuit = Suit | "trump";

export interface TrumpContext {
  levelRank: Rank;
  /** Null only before trump is determined (dealing); there is never a no-trump round. */
  trumpSuit: Suit | null;
}

/** Number of ordinary (non-level) ranks in every suit. */
const ORDINARY_RANK_COUNT = RANKS.length - 1;

/** Ladder positions inside the trump suit, above the ordinary trump-suit ranks. */
export const OFF_SUIT_LEVEL_STRENGTH = ORDINARY_RANK_COUNT; // 12
export const TRUMP_SUIT_LEVEL_STRENGTH = ORDINARY_RANK_COUNT + 1; // 13
export const SMALL_JOKER_STRENGTH = ORDINARY_RANK_COUNT + 2; // 14
export const BIG_JOKER_STRENGTH = ORDINARY_RANK_COUNT + 3; // 15

export function isLevelCard(card: Card, levelRank: Rank): boolean {
  return card.kind === "standard" && card.rank === levelRank;
}

export function isTrump(card: Card, ctx: TrumpContext): boolean {
  return getEffectiveSuit(card, ctx) === "trump";
}

/** Jokers and all level cards are trump; so are ordinary cards of the trump suit. */
export function getEffectiveSuit(card: Card, ctx: TrumpContext): EffectiveSuit {
  if (card.kind === "joker") return "trump";
  if (card.rank === ctx.levelRank) return "trump";
  if (card.suit === ctx.trumpSuit) return "trump";
  return card.suit;
}

/** Position of an ordinary rank once the level rank is removed from the ladder. */
function ordinaryPosition(rank: Rank, levelRank: Rank): number {
  const r = RANKS.indexOf(rank);
  const l = RANKS.indexOf(levelRank);
  return r < l ? r : r - 1;
}

/**
 * Strength of a card within its effective suit (higher is stronger).
 * Only comparable between cards of the same effective suit.
 */
export function getCardStrength(card: Card, ctx: TrumpContext): number {
  if (card.kind === "joker") return card.joker === "big" ? BIG_JOKER_STRENGTH : SMALL_JOKER_STRENGTH;
  if (card.rank === ctx.levelRank) {
    return card.suit === ctx.trumpSuit ? TRUMP_SUIT_LEVEL_STRENGTH : OFF_SUIT_LEVEL_STRENGTH;
  }
  return ordinaryPosition(card.rank, ctx.levelRank);
}

/**
 * Trick-power comparison. Positive when `a` beats `b`.
 * - same effective suit: by strength (equal strength → 0);
 * - trump beats non-trump;
 * - two different non-trump suits are incomparable → 0.
 * Trick resolution additionally applies "first played wins ties".
 */
export function compareCards(a: Card, b: Card, ctx: TrumpContext): number {
  const sa = getEffectiveSuit(a, ctx);
  const sb = getEffectiveSuit(b, ctx);
  if (sa === sb) return getCardStrength(a, ctx) - getCardStrength(b, ctx);
  if (sa === "trump") return 1;
  if (sb === "trump") return -1;
  return 0;
}

export interface LadderRung {
  strength: number;
  /** Face keys (see faceKey) that occupy this rung; off-suit level cards share a rung. */
  faces: string[];
}

/**
 * Explicit effective-rank ladder for one effective suit, lowest rung first.
 * Rungs are consecutive in strength, so tractors are runs of consecutive rungs.
 */
export function buildEffectiveRankLadder(suit: EffectiveSuit, ctx: TrumpContext): LadderRung[] {
  const ordinarySuit: Suit | null = suit === "trump" ? ctx.trumpSuit : suit;
  const rungs: LadderRung[] = [];
  if (ordinarySuit !== null) {
    for (const rank of RANKS) {
      if (rank === ctx.levelRank) continue;
      const card = standardCard(ordinarySuit, rank);
      rungs.push({ strength: getCardStrength(card, ctx), faces: [faceKey(card)] });
    }
  }
  if (suit === "trump") {
    const offSuit = SUITS.filter((s) => s !== ctx.trumpSuit).map((s) => faceKey(standardCard(s, ctx.levelRank)));
    rungs.push({ strength: OFF_SUIT_LEVEL_STRENGTH, faces: offSuit });
    if (ctx.trumpSuit !== null) {
      rungs.push({ strength: TRUMP_SUIT_LEVEL_STRENGTH, faces: [faceKey(standardCard(ctx.trumpSuit, ctx.levelRank))] });
    }
    rungs.push({ strength: SMALL_JOKER_STRENGTH, faces: [faceKey(jokerCard("small"))] });
    rungs.push({ strength: BIG_JOKER_STRENGTH, faces: [faceKey(jokerCard("big"))] });
  }
  return rungs;
}

/** Display order of suits in a sorted hand (alternating colours), trump first. */
const DISPLAY_SUIT_ORDER: readonly EffectiveSuit[] = ["trump", "spades", "hearts", "clubs", "diamonds"];

/**
 * Sort for display: trump first, then the other suits; strongest first within
 * a suit. Ties (equal-strength off-suit level cards, duplicate copies) are
 * broken by printed suit then id so the order is stable.
 */
export function sortCardsForDisplay(cards: readonly Card[], ctx: TrumpContext): Card[] {
  return cards.slice().sort((a, b) => {
    const sa = DISPLAY_SUIT_ORDER.indexOf(getEffectiveSuit(a, ctx));
    const sb = DISPLAY_SUIT_ORDER.indexOf(getEffectiveSuit(b, ctx));
    if (sa !== sb) return sa - sb;
    const diff = getCardStrength(b, ctx) - getCardStrength(a, ctx);
    if (diff !== 0) return diff;
    const pa = a.kind === "standard" ? DISPLAY_SUIT_ORDER.indexOf(a.suit) : 0;
    const pb = b.kind === "standard" ? DISPLAY_SUIT_ORDER.indexOf(b.suit) : 0;
    if (pa !== pb) return pa - pb;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Ascending by effective strength within a single effective suit (weakest first). */
export function sortByStrengthAscending(cards: readonly Card[], ctx: TrumpContext): Card[] {
  return sortCardsForDisplay(cards, ctx).reverse();
}
