/**
 * Legal-move construction from a single player's perspective (own hand plus
 * public trick). Used by bots and the "auto-play" debug tool; these helpers
 * never need hidden information.
 */
import { pointValue, type Card } from "./cards.js";
import { getCardStrength, getEffectiveSuit, type TrumpContext } from "./ranking.js";
import type { RuleSet } from "./rules.js";
import { decompose, selectStructuredCards } from "./structure.js";
import type { LeadAnalysis } from "./trick.js";

/** Cheapest cards to give away: non-trump before trump, non-points before points, weak before strong. */
export function sortByDiscardPreference(cards: readonly Card[], ctx: TrumpContext): Card[] {
  const weight = (c: Card): number =>
    (getEffectiveSuit(c, ctx) === "trump" ? 1000 : 0) + (pointValue(c) > 0 ? 100 : 0) + getCardStrength(c, ctx);
  return cards.slice().sort((a, b) => weight(a) - weight(b) || (a.id < b.id ? -1 : 1));
}

function fillTo(chosen: Card[], pool: readonly Card[], n: number): Card[] {
  const ids = new Set(chosen.map((c) => c.id));
  const out = chosen.slice();
  for (const card of pool) {
    if (out.length >= n) break;
    if (!ids.has(card.id)) {
      out.push(card);
      ids.add(card.id);
    }
  }
  return out;
}

export interface FollowOptions {
  /** When void in a non-trump led suit, ruff with a full-structure trump play if possible. */
  preferRuff?: boolean;
  /** Fill free slots with point cards first (feeding a partner who is winning). */
  preferPoints?: boolean;
}

/** Builds a legal follow for `hand` against `lead`. */
export function suggestFollow(hand: readonly Card[], lead: LeadAnalysis, ctx: TrumpContext, rules: RuleSet, options: FollowOptions = {}): Card[] {
  const n = lead.cards.length;
  const order = (cards: readonly Card[]): Card[] => {
    const sorted = sortByDiscardPreference(cards, ctx);
    return options.preferPoints ? sorted.sort((a, b) => pointValue(b) - pointValue(a)) : sorted;
  };
  const inSuit = hand.filter((c) => getEffectiveSuit(c, ctx) === lead.suit);
  const others = order(hand.filter((c) => getEffectiveSuit(c, ctx) !== lead.suit));
  if (inSuit.length <= n) {
    if (inSuit.length === 0 && options.preferRuff && lead.suit !== "trump") {
      const trumps = hand.filter((c) => getEffectiveSuit(c, ctx) === "trump");
      if (trumps.length >= n) {
        const structured = selectStructuredCards(trumps, lead.shape, ctx, rules);
        return fillTo(structured, sortByDiscardPreference(trumps, ctx), n);
      }
    }
    return fillTo(inSuit, others, n);
  }
  const structured = selectStructuredCards(inSuit, lead.shape, ctx, rules);
  return fillTo(structured, order(inSuit), n);
}

/** Candidate leads by structure: every tractor, pair and single the hand can lead. */
export function leadCandidates(hand: readonly Card[], ctx: TrumpContext, rules: RuleSet): { tractors: Card[][]; pairs: Card[][]; singles: Card[][] } {
  const bySuit = new Map<string, Card[]>();
  for (const card of hand) {
    const suit = getEffectiveSuit(card, ctx);
    const list = bySuit.get(suit);
    if (list) list.push(card);
    else bySuit.set(suit, [card]);
  }
  const tractors: Card[][] = [];
  const pairs: Card[][] = [];
  for (const cards of bySuit.values()) {
    for (const component of decompose(cards, ctx, rules)) {
      if (component.type === "tractor") tractors.push(component.cards);
      if (component.type === "pair") pairs.push(component.cards);
    }
  }
  return { tractors, pairs, singles: hand.map((c) => [c]) };
}
