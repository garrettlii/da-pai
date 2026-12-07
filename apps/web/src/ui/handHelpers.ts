import {
  analyzeLead,
  decompose,
  getEffectiveSuit,
  SUIT_NAME,
  type Card,
  type EffectiveSuit,
  type LeadAnalysis,
  type LeadKind,
  type RuleSet,
  type TrumpContext,
} from "@shengji/game-engine";
import { SUIT_NAME_ZH } from "./labels";

export type SelectionLeadDescription =
  | { ok: true; kind: LeadKind; suit: EffectiveSuit; label: string; zhLabel: string }
  | { ok: false; message: string; zhMessage: string };

function formatEffectiveSuit(suit: EffectiveSuit, zhOnly = false): string {
  if (zhOnly) return suit === "trump" ? "主" : SUIT_NAME_ZH[suit];
  return suit === "trump" ? "Trump" : SUIT_NAME[suit];
}

/**
 * Analyzes a candidate lead selection using the engine's `analyzeLead` and
 * formats a human-friendly summary for the action bar.
 */
export function describeSelectionLead(
  cards: readonly Card[],
  ctx: TrumpContext,
  rules: RuleSet,
): SelectionLeadDescription {
  const analysis = analyzeLead(cards, ctx, rules);
  if (!analysis.ok) {
    const zhMessage = analysis.error.code === "LEAD_MUST_BE_SINGLE_SUIT" ? "必须同花色出牌" : "牌型有误";
    return { ok: false, message: analysis.error.message, zhMessage };
  }
  const { lead } = analysis;
  const suitLabel = formatEffectiveSuit(lead.suit, false);
  const zhSuitLabel = formatEffectiveSuit(lead.suit, true);
  switch (lead.kind) {
    case "single":
      return {
        ok: true,
        kind: "single",
        suit: lead.suit,
        label: `Single · ${suitLabel}`,
        zhLabel: `单张 · ${zhSuitLabel}`,
      };
    case "pair":
      return {
        ok: true,
        kind: "pair",
        suit: lead.suit,
        label: `Pair · ${suitLabel}`,
        zhLabel: `对子 · ${zhSuitLabel}`,
      };
    case "tractor": {
      const pairCount = lead.shape.tractorLengths[0] ?? Math.floor(lead.cards.length / 2);
      return {
        ok: true,
        kind: "tractor",
        suit: lead.suit,
        label: `${pairCount}-Pair Tractor · ${suitLabel}`,
        zhLabel: `${pairCount}连拖拉机 · ${zhSuitLabel}`,
      };
    }
    case "throw":
      return {
        ok: true,
        kind: "throw",
        suit: lead.suit,
        label: `Throw (${lead.cards.length} cards) · ${suitLabel}`,
        zhLabel: `甩牌 (${lead.cards.length}张) · ${zhSuitLabel}`,
      };
  }
}

/**
 * In two-deck mode, returns all card IDs belonging to the canonical tractor or
 * pair containing `card` within its effective suit; otherwise returns `[card.id]`.
 */
export function findMatchingGroupIds(
  card: Card,
  hand: readonly Card[],
  ctx: TrumpContext,
  rules: RuleSet,
): string[] {
  if (!rules.allowPairs) return [card.id];
  const suit = getEffectiveSuit(card, ctx);
  const suitCards = hand.filter((c) => getEffectiveSuit(c, ctx) === suit);
  if (!suitCards.some((c) => c.id === card.id)) return [card.id];
  const components = decompose(suitCards, ctx, rules);
  const match = components.find(
    (c) => (c.type === "tractor" || c.type === "pair") && c.cards.some((member) => member.id === card.id),
  );
  return match ? match.cards.map((c) => c.id) : [card.id];
}

/** Returns IDs of all cards in `hand` matching `leadSuit`. */
export function getInSuitFollowIds(
  hand: readonly Card[],
  leadSuit: EffectiveSuit,
  ctx: TrumpContext,
): string[] {
  return hand.filter((c) => getEffectiveSuit(c, ctx) === leadSuit).map((c) => c.id);
}

/**
 * Advisory helper for following: when `hand` holds at least as many cards of
 * `lead.suit` as `lead.cards.length`, returns a Set of card IDs in other
 * effective suits (which can never be legally played). Otherwise returns an
 * empty Set.
 */
export function getUnplayableIdsForFollow(
  hand: readonly Card[],
  lead: LeadAnalysis | null | undefined,
  ctx: TrumpContext,
  _rules: RuleSet,
): Set<string> {
  if (!lead) return new Set();
  const inSuitCount = hand.reduce((count, c) => (getEffectiveSuit(c, ctx) === lead.suit ? count + 1 : count), 0);
  if (inSuitCount < lead.cards.length) return new Set();
  const unplayable = new Set<string>();
  for (const card of hand) {
    if (getEffectiveSuit(card, ctx) !== lead.suit) {
      unplayable.add(card.id);
    }
  }
  return unplayable;
}
