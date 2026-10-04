/**
 * Card structure: pairs, tractors, canonical decomposition and structural
 * matching. Everything that reasons about "shape" lives here.
 *
 * Definitions (two-deck only; one-deck mode has no pairs/tractors at all):
 * - Pair: two physically distinct copies of the identical printed card.
 * - Tractor: two or more pairs whose strengths are consecutive on the
 *   effective-rank ladder of a single effective suit (see ranking.ts).
 *
 * Structural matching ("profile")
 * -------------------------------
 * A lead (single, pair, tractor or throw) has a canonical shape: tractor
 * lengths, a total pair count and singles. How well a set of same-suit cards
 * matches that shape is measured by a {@link StructureProfile}:
 *   1. tractorVector — runs of consecutive pairs (length ≥ 2) assigned to the
 *      lead's tractor components (each run no longer than its component),
 *      sorted descending and compared lexicographically. Longest tractor
 *      first, then the next longest, and so on.
 *   2. pairs — pairs used, capped by the lead's total pair count.
 * Profiles are monotone: a subset never has a better profile than its
 * superset. A follower must reach the best profile their in-suit cards allow;
 * a ruff/beat must reach the lead's full profile.
 */
import { faceKey, type Card } from "./cards.js";
import { BIG_JOKER_STRENGTH, getCardStrength, getEffectiveSuit, type EffectiveSuit, type TrumpContext } from "./ranking.js";
import type { RuleSet } from "./rules.js";

export interface PairUnit {
  face: string;
  strength: number;
  cards: [Card, Card];
}

export type Component =
  | { type: "single"; suit: EffectiveSuit; cards: Card[]; topStrength: number }
  | { type: "pair"; suit: EffectiveSuit; cards: Card[]; topStrength: number }
  | { type: "tractor"; suit: EffectiveSuit; cards: Card[]; topStrength: number; pairCount: number };

export interface LeadShape {
  size: number;
  /** Tractor component lengths in pairs, sorted descending. */
  tractorLengths: number[];
  /** Pairs across all pair and tractor components. */
  totalPairs: number;
  singles: number;
}

export interface StructureProfile {
  tractorVector: number[];
  pairs: number;
}

export interface TractorRun {
  top: number;
  length: number;
}

type ShapeRules = Pick<RuleSet, "allowPairs" | "allowTractors">;

export function componentPairCount(component: Component): number {
  switch (component.type) {
    case "single":
      return 0;
    case "pair":
      return 1;
    case "tractor":
      return component.pairCount;
  }
}

/** Effective suit shared by all cards, or null if they span several suits. */
export function commonEffectiveSuit(cards: readonly Card[], ctx: TrumpContext): EffectiveSuit | null {
  const first = cards[0];
  if (!first) return null;
  const suit = getEffectiveSuit(first, ctx);
  return cards.every((c) => getEffectiveSuit(c, ctx) === suit) ? suit : null;
}

export function isPair(cards: readonly Card[], rules: ShapeRules): boolean {
  const [a, b] = cards;
  return rules.allowPairs && cards.length === 2 && !!a && !!b && a.id !== b.id && faceKey(a) === faceKey(b);
}

/**
 * Disjoint pairs available among `cards`, strongest first. With two decks a
 * face has at most two copies, hence at most one pair per face.
 */
export function findPairs(cards: readonly Card[], ctx: TrumpContext): PairUnit[] {
  const byFace = new Map<string, Card[]>();
  for (const card of cards) {
    const key = faceKey(card);
    const list = byFace.get(key);
    if (list) list.push(card);
    else byFace.set(key, [card]);
  }
  const units: PairUnit[] = [];
  for (const [face, list] of byFace) {
    for (let i = 0; i + 1 < list.length; i += 2) {
      const a = list[i] as Card;
      const b = list[i + 1] as Card;
      units.push({ face, strength: getCardStrength(a, ctx), cards: [a, b] });
    }
  }
  return units.sort((x, y) => y.strength - x.strength || (x.face < y.face ? -1 : x.face > y.face ? 1 : 0));
}

export function isTractor(cards: readonly Card[], ctx: TrumpContext, rules: ShapeRules): boolean {
  if (!rules.allowTractors || cards.length < 4 || cards.length % 2 !== 0) return false;
  if (commonEffectiveSuit(cards, ctx) === null) return false;
  const units = findPairs(cards, ctx);
  if (units.length * 2 !== cards.length) return false;
  for (let i = 1; i < units.length; i++) {
    if ((units[i - 1] as PairUnit).strength - (units[i] as PairUnit).strength !== 1) return false;
  }
  return true;
}

/** Longest run of consecutive strengths, one unit per strength; ties prefer the highest run. */
function longestRun(units: readonly PairUnit[]): PairUnit[] {
  let best: PairUnit[] = [];
  let current: PairUnit[] = [];
  for (const unit of units) {
    const last = current[current.length - 1];
    if (last && last.strength === unit.strength) continue; // another unit on the same rung
    if (last && last.strength - 1 === unit.strength) current.push(unit);
    else current = [unit];
    if (current.length > best.length) best = current.slice();
  }
  return best;
}

/** Greedily extracts longest tractors first; leftover units stay pairs. */
function extractTractors(units: readonly PairUnit[], allowTractors: boolean): { tractors: PairUnit[][]; pairs: PairUnit[] } {
  let pool = units.slice();
  const tractors: PairUnit[][] = [];
  while (allowTractors) {
    const run = longestRun(pool);
    if (run.length < 2) break;
    tractors.push(run);
    pool = pool.filter((u) => !run.includes(u));
  }
  return { tractors, pairs: pool };
}

function compareComponentsForOrder(a: Component, b: Component): number {
  return componentPairCount(b) - componentPairCount(a) || b.topStrength - a.topStrength;
}

/**
 * Canonical decomposition of same-suit cards: longest tractors, then pairs,
 * then singles. Returned strongest-structure first (more pairs, then higher).
 */
export function decompose(cards: readonly Card[], ctx: TrumpContext, rules: ShapeRules): Component[] {
  const suit = commonEffectiveSuit(cards, ctx);
  if (suit === null) throw new Error("decompose() requires cards of a single effective suit");
  const units = rules.allowPairs ? findPairs(cards, ctx) : [];
  const { tractors, pairs } = extractTractors(units, rules.allowTractors);
  const used = new Set<string>();
  const components: Component[] = [];
  for (const run of tractors) {
    const runCards = run.flatMap((u) => u.cards);
    runCards.forEach((c) => used.add(c.id));
    components.push({ type: "tractor", suit, cards: runCards, topStrength: (run[0] as PairUnit).strength, pairCount: run.length });
  }
  for (const unit of pairs) {
    unit.cards.forEach((c) => used.add(c.id));
    components.push({ type: "pair", suit, cards: [...unit.cards], topStrength: unit.strength });
  }
  for (const card of cards) {
    if (!used.has(card.id)) components.push({ type: "single", suit, cards: [card], topStrength: getCardStrength(card, ctx) });
  }
  return components.sort(compareComponentsForOrder);
}

export function shapeOf(components: readonly Component[]): LeadShape {
  const tractorLengths: number[] = [];
  let totalPairs = 0;
  let singles = 0;
  let size = 0;
  for (const c of components) {
    size += c.cards.length;
    if (c.type === "tractor") tractorLengths.push(c.pairCount);
    if (c.type === "single") singles++;
    totalPairs += componentPairCount(c);
  }
  tractorLengths.sort((a, b) => b - a);
  return { size, tractorLengths, totalPairs, singles };
}

/** Lexicographic comparison of descending vectors, zero-padded. */
export function compareVectors(a: readonly number[], b: readonly number[]): number {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export function compareProfiles(a: StructureProfile, b: StructureProfile): number {
  return compareVectors(a.tractorVector, b.tractorVector) || a.pairs - b.pairs;
}

function pairCountsByStrength(units: readonly PairUnit[]): number[] {
  const counts = new Array<number>(BIG_JOKER_STRENGTH + 1).fill(0);
  for (const u of units) counts[u.strength] = (counts[u.strength] ?? 0) + 1;
  return counts;
}

function hasRun(counts: readonly number[], minLength: number): boolean {
  let run = 0;
  for (const c of counts) {
    run = c > 0 ? run + 1 : 0;
    if (run >= minLength) return true;
  }
  return false;
}

function insertDescending(vector: readonly number[], value: number): number[] {
  const out = vector.slice();
  let i = 0;
  while (i < out.length && (out[i] as number) >= value) i++;
  out.splice(i, 0, value);
  return out;
}

interface RunAssignment {
  vector: number[];
  runs: TractorRun[];
}

/**
 * Exact search for the lexicographically best tractor vector: assigns to each
 * lead tractor component (capacity `caps[i]` pairs) at most one run of
 * consecutive pairs from `counts`. Memoised on the remaining pair counts.
 * The descending-lexicographic order is compatible with multiset union, so
 * the best completion of a sub-problem is independent of earlier choices.
 */
function bestTractorAssignment(counts: number[], caps: readonly number[]): RunAssignment {
  const memo = new Map<string, RunAssignment>();
  const solve = (i: number): RunAssignment => {
    if (i >= caps.length || !hasRun(counts, 2)) return { vector: [], runs: [] };
    const key = `${i}|${counts.join(",")}`;
    const cached = memo.get(key);
    if (cached) return cached;
    let best = solve(i + 1);
    const cap = caps[i] as number;
    for (let top = counts.length - 1; top >= 1; top--) {
      if ((counts[top] as number) < 1) continue;
      let len = 1;
      counts[top] = (counts[top] as number) - 1;
      while (len < cap && top - len >= 0 && (counts[top - len] as number) > 0) {
        counts[top - len] = (counts[top - len] as number) - 1;
        len++;
        const sub = solve(i + 1);
        const candidate = insertDescending(sub.vector, len);
        if (compareVectors(candidate, best.vector) > 0) {
          best = { vector: candidate, runs: [{ top, length: len }, ...sub.runs] };
        }
      }
      for (let s = top - len + 1; s <= top; s++) counts[s] = (counts[s] as number) + 1;
    }
    memo.set(key, best);
    return best;
  };
  return solve(0);
}

function bestAssignmentFor(units: readonly PairUnit[], shape: LeadShape): RunAssignment {
  if (shape.tractorLengths.length === 0) return { vector: [], runs: [] };
  return bestTractorAssignment(pairCountsByStrength(units), shape.tractorLengths);
}

/**
 * Best structural match that `cards` (all in the lead's effective suit) can
 * offer against a lead of the given shape.
 */
export function structureProfile(cards: readonly Card[], shape: LeadShape, ctx: TrumpContext, rules: ShapeRules): StructureProfile {
  if (!rules.allowPairs || shape.totalPairs === 0) return { tractorVector: [], pairs: 0 };
  const units = findPairs(cards, ctx);
  const assignment = rules.allowTractors ? bestAssignmentFor(units, shape) : { vector: [], runs: [] };
  return { tractorVector: assignment.vector, pairs: Math.min(shape.totalPairs, units.length) };
}

/** The profile a play must reach to fully match (and therefore possibly beat) a lead. */
export function fullProfile(shape: LeadShape): StructureProfile {
  return { tractorVector: shape.tractorLengths.slice(), pairs: shape.totalPairs };
}

export function matchesShapeFully(cards: readonly Card[], shape: LeadShape, ctx: TrumpContext, rules: ShapeRules): boolean {
  if (cards.length !== shape.size) return false;
  return compareProfiles(structureProfile(cards, shape, ctx, rules), fullProfile(shape)) === 0;
}

/**
 * Chooses the concrete cards realising the best structural match: tractor
 * runs first, then extra pairs (weakest first). Used to build legal follows.
 */
export function selectStructuredCards(cards: readonly Card[], shape: LeadShape, ctx: TrumpContext, rules: ShapeRules): Card[] {
  if (!rules.allowPairs || shape.totalPairs === 0) return [];
  const units = findPairs(cards, ctx);
  const assignment = rules.allowTractors ? bestAssignmentFor(units, shape) : { vector: [], runs: [] };
  const remaining = units.slice();
  const chosen: PairUnit[] = [];
  const take = (strength: number): void => {
    const idx = remaining.findIndex((u) => u.strength === strength);
    if (idx < 0) throw new Error("selectStructuredCards: run assignment out of sync");
    chosen.push(remaining[idx] as PairUnit);
    remaining.splice(idx, 1);
  };
  for (const run of assignment.runs) {
    for (let s = run.top; s > run.top - run.length; s--) take(s);
  }
  remaining.sort((a, b) => a.strength - b.strength);
  while (chosen.length < shape.totalPairs && remaining.length > 0) chosen.push(remaining.shift() as PairUnit);
  return chosen.flatMap((u) => u.cards);
}

/**
 * Strength of the play's primary component (the lead's first canonical
 * component type: longest tractor, else pair, else single), choosing the
 * strongest such component that still leaves the rest of the shape matched.
 * Precondition: `matchesShapeFully(cards, shape)`.
 */
export function primaryStrength(cards: readonly Card[], shape: LeadShape, ctx: TrumpContext, rules: ShapeRules): number {
  const [primaryLength, ...otherLengths] = shape.tractorLengths;
  if (primaryLength !== undefined && rules.allowTractors) {
    const units = findPairs(cards, ctx);
    const counts = pairCountsByStrength(units);
    for (let top = counts.length - 1; top >= primaryLength - 1; top--) {
      let ok = true;
      for (let s = top; s > top - primaryLength; s--) if ((counts[s] as number) < 1) ok = false;
      if (!ok) continue;
      for (let s = top; s > top - primaryLength; s--) counts[s] = (counts[s] as number) - 1;
      const rest = bestTractorAssignment(counts, otherLengths);
      for (let s = top; s > top - primaryLength; s--) counts[s] = (counts[s] as number) + 1;
      if (compareVectors(rest.vector, otherLengths) === 0) return top;
    }
    throw new Error("primaryStrength: play does not match the lead shape");
  }
  if (shape.totalPairs > 0) {
    const top = findPairs(cards, ctx)[0];
    if (!top) throw new Error("primaryStrength: play does not match the lead shape");
    return top.strength;
  }
  return Math.max(...cards.map((c) => getCardStrength(c, ctx)));
}

/** True if `cards` (one opponent's cards in the component's suit) contain a strictly stronger component of the same type. */
export function canBeatComponent(cards: readonly Card[], component: Component, ctx: TrumpContext): boolean {
  const inSuit = cards.filter((c) => getEffectiveSuit(c, ctx) === component.suit);
  switch (component.type) {
    case "single":
      return inSuit.some((c) => getCardStrength(c, ctx) > component.topStrength);
    case "pair":
      return findPairs(inSuit, ctx).some((u) => u.strength > component.topStrength);
    case "tractor": {
      const counts = pairCountsByStrength(findPairs(inSuit, ctx));
      for (let top = component.topStrength + 1; top < counts.length; top++) {
        let ok = true;
        for (let s = top; s > top - component.pairCount; s--) if (s < 0 || (counts[s] as number) < 1) ok = false;
        if (ok) return true;
      }
      return false;
    }
  }
}
