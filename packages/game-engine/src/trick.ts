/**
 * Trick play: lead analysis, following obligations and winner resolution
 * (GAMERULES.md §21–24, §29).
 *
 * Following (all in terms of EFFECTIVE suits):
 * - With ≥ n cards of the led suit, all n response cards come from that suit;
 *   with fewer, every card of that suit must be played and the rest is free.
 * - Two-deck only: within the led suit the response must reach the best
 *   structural profile the hand allows (see structure.ts): tractors as long
 *   as possible (up to the lead's tractor lengths), then as many pairs as
 *   possible, then singles. One-deck mode never has structural obligations.
 *
 * Winning:
 * - A play can only win if it is entirely in the led suit or entirely trump
 *   and fully matches the lead's structure (a trump pair beats a non-trump
 *   pair; two unrelated trump singles do not).
 * - Trump beats the led suit; otherwise the primary component's strength
 *   decides. Equal strength → the earlier play wins.
 * - A successful throw (甩牌) can only be beaten by a full-structure trump
 *   ruff of a non-trump throw; same-suit responses never beat a throw.
 */
import type { Card } from "./cards.js";
import { violation, type RuleViolation } from "./errors.js";
import { getEffectiveSuit, type EffectiveSuit, type TrumpContext } from "./ranking.js";
import type { RuleSet } from "./rules.js";
import {
  commonEffectiveSuit,
  compareVectors,
  decompose,
  isPair,
  isTractor,
  matchesShapeFully,
  primaryStrength,
  shapeOf,
  structureProfile,
  type Component,
  type LeadShape,
} from "./structure.js";

export type LeadKind = "single" | "pair" | "tractor" | "throw";

export interface LeadAnalysis {
  kind: LeadKind;
  suit: EffectiveSuit;
  cards: Card[];
  /** Canonical components, strongest structure first. */
  components: Component[];
  shape: LeadShape;
}

export type LeadAnalysisResult = { ok: true; lead: LeadAnalysis } | { ok: false; error: RuleViolation };

export function analyzeLead(cards: readonly Card[], ctx: TrumpContext, rules: RuleSet): LeadAnalysisResult {
  if (cards.length === 0) return { ok: false, error: violation("NO_CARDS", "Select at least one card.") };
  const suit = commonEffectiveSuit(cards, ctx);
  if (suit === null) {
    return { ok: false, error: violation("LEAD_MUST_BE_SINGLE_SUIT", "All led cards must belong to the same effective suit.") };
  }
  const components = decompose(cards, ctx, rules);
  let kind: LeadKind = "throw";
  if (cards.length === 1) kind = "single";
  else if (isPair(cards, rules)) kind = "pair";
  else if (isTractor(cards, ctx, rules)) kind = "tractor";
  return { ok: true, lead: { kind, suit, cards: cards.slice(), components, shape: shapeOf(components) } };
}

/**
 * Validates a follow. `hand` is the follower's full hand (including `played`).
 * Returns null when legal.
 */
export function validateFollow(
  hand: readonly Card[],
  played: readonly Card[],
  lead: LeadAnalysis,
  ctx: TrumpContext,
  rules: RuleSet,
): RuleViolation | null {
  const n = lead.cards.length;
  if (played.length !== n) return violation("WRONG_CARD_COUNT", `You must play exactly ${n} card${n === 1 ? "" : "s"}.`);
  const handInSuit = hand.filter((c) => getEffectiveSuit(c, ctx) === lead.suit);
  const playedInSuit = played.filter((c) => getEffectiveSuit(c, ctx) === lead.suit);
  const required = Math.min(n, handInSuit.length);
  if (playedInSuit.length < required) {
    return violation("MUST_FOLLOW_SUIT", "You must follow the led suit with as many cards as you can.");
  }
  if (!rules.allowPairs) return null;
  const best = structureProfile(handInSuit, lead.shape, ctx, rules);
  const actual = structureProfile(playedInSuit, lead.shape, ctx, rules);
  if (compareVectors(actual.tractorVector, best.tractorVector) < 0) {
    return violation("MUST_PLAY_TRACTOR", "You must play the longest tractor structure you hold in the led suit.");
  }
  if (actual.pairs < best.pairs) {
    return violation("MUST_PLAY_PAIR", "You must play pairs in the led suit when you have them.");
  }
  return null;
}

export interface PlayKey {
  trump: boolean;
  strength: number;
}

/** Key of the lead itself. */
export function leadKey(lead: LeadAnalysis): PlayKey {
  return { trump: lead.suit === "trump", strength: (lead.components[0] as Component).topStrength };
}

/** Key of a response, or null if the response cannot win the trick. */
export function responseKey(cards: readonly Card[], lead: LeadAnalysis, ctx: TrumpContext, rules: RuleSet): PlayKey | null {
  const suit = commonEffectiveSuit(cards, ctx);
  if (suit === null) return null;
  if (suit === lead.suit) {
    if (lead.kind === "throw") return null;
  } else if (suit !== "trump") {
    return null;
  }
  if (!matchesShapeFully(cards, lead.shape, ctx, rules)) return null;
  return { trump: suit === "trump", strength: primaryStrength(cards, lead.shape, ctx, rules) };
}

function beats(challenger: PlayKey, holder: PlayKey): boolean {
  if (challenger.trump !== holder.trump) return challenger.trump;
  return challenger.strength > holder.strength;
}

export interface PlayedCards {
  cards: Card[];
}

/** Index (into `plays`, lead first) of the winning play. */
export function determineTrickWinner(plays: readonly PlayedCards[], ctx: TrumpContext, rules: RuleSet): number {
  const leadPlay = plays[0];
  if (!leadPlay) throw new Error("determineTrickWinner: empty trick");
  const analysis = analyzeLead(leadPlay.cards, ctx, rules);
  if (!analysis.ok) throw new Error(`determineTrickWinner: invalid lead (${analysis.error.code})`);
  const lead = analysis.lead;
  let bestIndex = 0;
  let bestKey = leadKey(lead);
  for (let i = 1; i < plays.length; i++) {
    const key = responseKey((plays[i] as PlayedCards).cards, lead, ctx, rules);
    if (key && beats(key, bestKey)) {
      bestIndex = i;
      bestKey = key;
    }
  }
  return bestIndex;
}
