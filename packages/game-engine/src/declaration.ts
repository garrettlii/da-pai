/**
 * 亮主 / 反主 — trump declaration (GAMERULES.md §10–12, §14).
 *
 * - Only cards whose printed rank equals the level rank may declare.
 * - Jokers never declare or change trump; there is no 无主.
 * - A single level card establishes trump; another single cannot override it.
 * - Two-deck only: an identical pair of level cards overrides a single
 *   (including the declarer reinforcing their own single, or switching suit).
 * - A pair can never be overridden, so a pair locks trump.
 * - One-deck: pairs do not exist, so the first single locks trump.
 */
import { faceKey, type Card, type Rank, type Suit } from "./cards.js";
import { violation, type RuleViolation } from "./errors.js";
import type { RuleSet } from "./rules.js";
import type { Seat } from "./seats.js";

export type DeclarationKind = "single" | "pair";

export interface Declaration {
  seat: Seat;
  kind: DeclarationKind;
  suit: Suit;
  /** Publicly revealed cards; they stay in the declarer's hand. */
  cards: Card[];
}

export type DeclarationCheck = { ok: true; kind: DeclarationKind; suit: Suit } | { ok: false; error: RuleViolation };

/** Whether the current declaration can still be overridden (only a two-deck single can). */
export function isDeclarationLocked(current: Declaration | null, rules: RuleSet): boolean {
  if (!current) return false;
  return current.kind === "pair" || !rules.allowPairToOverrideSingleTrump;
}

/**
 * Validates a declaration attempt. `cards` must already be verified to be in
 * the declarer's hand.
 */
export function checkDeclaration(cards: readonly Card[], current: Declaration | null, levelRank: Rank, rules: RuleSet): DeclarationCheck {
  if (cards.length === 0 || cards.length > 2) {
    return { ok: false, error: violation("INVALID_TRUMP_DECLARATION", "Declare with one level card, or an identical pair in two-deck mode.") };
  }
  if (cards.some((c) => c.kind === "joker")) {
    return { ok: false, error: violation("JOKER_CANNOT_DECLARE", "Jokers can never declare or change trump.") };
  }
  const standard = cards.filter((c) => c.kind === "standard");
  const first = standard[0];
  if (!first || standard.length !== cards.length || standard.some((c) => c.rank !== levelRank)) {
    return { ok: false, error: violation("INVALID_TRUMP_DECLARATION", `Only level cards (${levelRank}) can declare trump.`) };
  }
  let kind: DeclarationKind = "single";
  if (cards.length === 2) {
    if (!rules.allowPairs) {
      return { ok: false, error: violation("INVALID_TRUMP_DECLARATION", "Pairs do not exist in one-deck mode.") };
    }
    if (faceKey(cards[0] as Card) !== faceKey(cards[1] as Card)) {
      return { ok: false, error: violation("INVALID_TRUMP_DECLARATION", "A pair declaration needs two identical level cards.") };
    }
    kind = "pair";
  }
  if (current) {
    if (current.kind === "pair") {
      return kind === "pair"
        ? { ok: false, error: violation("PAIR_CANNOT_OVERRIDE_PAIR", "A pair cannot override another pair.") }
        : { ok: false, error: violation("TRUMP_ALREADY_LOCKED", "Trump is locked by a pair declaration.") };
    }
    if (kind === "single") {
      return { ok: false, error: violation("SINGLE_CANNOT_OVERRIDE_SINGLE", "A single level card cannot override an existing single.") };
    }
    if (!rules.allowPairToOverrideSingleTrump) {
      return { ok: false, error: violation("TRUMP_ALREADY_LOCKED", "Trump is already established.") };
    }
  }
  return { ok: true, kind, suit: first.suit };
}

export interface DeclarationOption {
  kind: DeclarationKind;
  suit: Suit;
  cards: Card[];
}

/** Declarations currently available to a hand (UI hint; the server re-validates). */
export function getDeclarationOptions(hand: readonly Card[], current: Declaration | null, levelRank: Rank, rules: RuleSet): DeclarationOption[] {
  const options: DeclarationOption[] = [];
  const bySuit = new Map<Suit, Card[]>();
  for (const card of hand) {
    if (card.kind !== "standard" || card.rank !== levelRank) continue;
    const list = bySuit.get(card.suit);
    if (list) list.push(card);
    else bySuit.set(card.suit, [card]);
  }
  for (const [suit, cards] of bySuit) {
    const candidates: Card[][] = [[cards[0] as Card]];
    if (cards.length >= 2) candidates.push([cards[0] as Card, cards[1] as Card]);
    for (const attempt of candidates) {
      const check = checkDeclaration(attempt, current, levelRank, rules);
      if (check.ok) options.push({ kind: check.kind, suit, cards: attempt });
    }
  }
  return options;
}
