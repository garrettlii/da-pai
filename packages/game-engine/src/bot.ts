/**
 * Heuristic bots. A bot sees exactly what a human in its seat sees (its
 * PlayerGameView), so bots can never cheat with hidden information. Their
 * "memory" is rebuilt from public history each turn:
 * - unseen cards = full deck minus own hand, every played card, and (for
 *   the dealer) the buried kitty;
 * - voids = a player who did not follow the led suit has none left.
 *
 * Strategy in short: declare only with a decent trump holding; bury short
 * suits and avoid burying points; lead cards nobody unseen can beat (as a
 * safe 甩牌 when possible); otherwise lead low from the shortest side suit.
 * When following, every legal play is scored by expected points won or
 * lost for the bot's team minus the strength the play spends.
 */
import { createDeck, faceKey, pointValue, totalPoints, type Card } from "./cards.js";
import { getDeclarationOptions, type DeclarationOption } from "./declaration.js";
import type { PlayerCommand } from "./game.js";
import { sortByDiscardPreference, suggestFollow } from "./hints.js";
import { getCardStrength, getEffectiveSuit, type EffectiveSuit, type TrumpContext } from "./ranking.js";
import type { Rng } from "./rng.js";
import { partnerOf, seatAfter, teamOf, type Seat } from "./seats.js";
import { canBeatComponent, decompose } from "./structure.js";
import type { TrickPlay } from "./state.js";
import { analyzeLead, determineTrickWinner, validateFollow, type LeadAnalysis } from "./trick.js";
import type { PlayerGameView } from "./view.js";

export interface BotOptions {
  /** Chance per opportunity to declare trump when a worthwhile declaration is available. */
  declareChance?: number;
  /** 0 disables throws. Any other value lets the bot make throws it knows cannot be beaten. */
  throwChance?: number;
  /** Always lead a single card (debug fast-forward keeps hand sizes in step). */
  leadSinglesOnly?: boolean;
}

export function viewTrumpContext(view: PlayerGameView): TrumpContext {
  return { levelRank: view.levelRank, trumpSuit: view.trumpSuit };
}

interface Knowledge {
  ctx: TrumpContext;
  /** Cards this seat has not seen: other hands plus (for non-dealers) the buried kitty. */
  unseen: Card[];
  voids: Map<Seat, Set<EffectiveSuit>>;
}

function gatherKnowledge(view: PlayerGameView): Knowledge {
  const ctx = viewTrumpContext(view);
  const seen = new Set(view.hand.map((c) => c.id));
  for (const c of view.buried ?? []) seen.add(c.id);
  const voids = new Map<Seat, Set<EffectiveSuit>>();
  const tricks = view.currentTrick ? [...view.completedTricks, view.currentTrick] : view.completedTricks;
  for (const trick of tricks) {
    const lead = trick.plays[0];
    if (!lead) continue;
    const suit = getEffectiveSuit(lead.cards[0] as Card, ctx);
    for (const play of trick.plays) {
      for (const c of play.cards) seen.add(c.id);
      if (play !== lead && play.cards.some((c) => getEffectiveSuit(c, ctx) !== suit)) {
        const set = voids.get(play.seat) ?? new Set<EffectiveSuit>();
        set.add(suit);
        voids.set(play.seat, set);
      }
    }
  }
  return { ctx, unseen: createDeck(view.rules.deckCount).filter((c) => !seen.has(c.id)), voids };
}

function isVoid(k: Knowledge, seat: Seat, suit: EffectiveSuit): boolean {
  return k.voids.get(seat)?.has(suit) ?? false;
}

function countSuit(cards: readonly Card[], suit: EffectiveSuit, ctx: TrumpContext): number {
  return cards.filter((c) => getEffectiveSuit(c, ctx) === suit).length;
}

function groupBySuit(cards: readonly Card[], ctx: TrumpContext): Map<EffectiveSuit, Card[]> {
  const bySuit = new Map<EffectiveSuit, Card[]>();
  for (const card of cards) {
    const suit = getEffectiveSuit(card, ctx);
    const list = bySuit.get(suit);
    if (list) list.push(card);
    else bySuit.set(suit, [card]);
  }
  return bySuit;
}

function opponentsOf(seat: Seat): [Seat, Seat] {
  return [seatAfter(seat, 1), seatAfter(seat, 3)];
}

/** A side-suit lead is likely to get ruffed if an opponent is known void or few cards of it remain out. */
function ruffRisk(view: PlayerGameView, k: Knowledge, suit: EffectiveSuit): boolean {
  if (suit === "trump" || countSuit(k.unseen, "trump", k.ctx) === 0) return false;
  return opponentsOf(view.seat).some((s) => isVoid(k, s, suit)) || countSuit(k.unseen, suit, k.ctx) < 3;
}

// ---------------------------------------------------------------- declaring

/** Trump cards the hand would hold if `option`'s suit became trump. */
function trumpHolding(hand: readonly Card[], option: DeclarationOption, view: PlayerGameView): number {
  const ctx: TrumpContext = { levelRank: view.declareRank, trumpSuit: option.suit };
  return countSuit(hand, "trump", ctx);
}

function chooseDeclaration(view: PlayerGameView, rng: Rng, declareChance: number): DeclarationOption | null {
  const choices = getDeclarationOptions(view.hand, view.declaration, view.declareRank, view.rules);
  if (choices.length === 0) return null;
  const best = choices
    .map((option) => ({ option, holding: trumpHolding(view.hand, option, view) + (option.kind === "pair" ? 1 : 0) }))
    .sort((a, b) => b.holding - a.holding)[0] as { option: DeclarationOption; holding: number };
  // 抢庄 last call: passing would only cause a redeal, so always take the deal if possible.
  if (view.phase === "TRUMP_FINALIZATION" && view.trump === null) return best.option;
  // Never override the partner's declaration.
  if (view.declaration && teamOf(view.declaration.seat) === teamOf(view.seat)) return null;
  // About a third of a random hand is trump; declare only with at least that much.
  if (best.holding < view.hand.length / 3) return null;
  return rng.nextInt(100) / 100 < declareChance ? best.option : null;
}

/** Attackers revolt whenever they can, to get a shot at the deal; defenders already have it. */
export function botWantsRevolt(view: PlayerGameView): boolean {
  const dealUndecided = view.dealerByDeclaration && view.trump === null;
  return view.canRevolt && !dealUndecided && teamOf(view.seat) !== view.defendingTeam;
}

// ---------------------------------------------------------------- burying

function chooseBury(view: PlayerGameView, ctx: TrumpContext): Card[] {
  const bySuit = groupBySuit(view.hand, ctx);
  const faces = new Map<string, number>();
  for (const c of view.hand) faces.set(faceKey(c), (faces.get(faceKey(c)) ?? 0) + 1);
  // Lower weight = buried first: short side suits (to create voids), no points, no pairs, no aces.
  const weight = (c: Card): number => {
    const suit = getEffectiveSuit(c, ctx);
    if (suit === "trump") return 1000 + getCardStrength(c, ctx);
    const isAce = c.kind === "standard" && c.rank === "A";
    return (
      (pointValue(c) > 0 ? 60 : 0) +
      (isAce ? 40 : 0) +
      ((faces.get(faceKey(c)) ?? 0) > 1 ? 25 : 0) +
      (bySuit.get(suit)?.length ?? 0) * 3 +
      getCardStrength(c, ctx) * 2
    );
  };
  return view.hand
    .slice()
    .sort((a, b) => weight(a) - weight(b) || (a.id < b.id ? -1 : 1))
    .slice(0, view.rules.kittySize);
}

// ---------------------------------------------------------------- leading

function chooseLead(view: PlayerGameView, k: Knowledge, allowThrows: boolean): Card[] {
  const { ctx } = k;
  const rules = view.rules;
  const bySuit = groupBySuit(view.hand, ctx);
  const unseenTrump = countSuit(k.unseen, "trump", ctx);

  // 1. Cards nobody unseen can beat. Trump only once we hold most of what is left.
  let bestBoss: { cards: Card[]; score: number } | null = null;
  for (const [suit, cards] of bySuit) {
    if (ruffRisk(view, k, suit)) continue;
    if (suit === "trump" && cards.length < unseenTrump) continue;
    const bosses = decompose(cards, ctx, rules).filter((c) => !canBeatComponent(k.unseen, c, ctx));
    if (bosses.length === 0) continue;
    const biggest = bosses.slice().sort((a, b) => b.cards.length - a.cards.length)[0]?.cards ?? [];
    const lead = allowThrows ? bosses.flatMap((c) => c.cards) : biggest;
    const score = lead.length * 10 + totalPoints(lead) + (suit === "trump" ? -5 : 0);
    if (!bestBoss || score > bestBoss.score) bestBoss = { cards: lead, score };
  }
  if (bestBoss) return bestBoss.cards;

  // 2. Give the partner a ruff: a side suit the partner is void in but the opponents are not.
  const partner = partnerOf(view.seat);
  if (unseenTrump > 0) {
    for (const [suit, cards] of bySuit) {
      if (suit === "trump" || !isVoid(k, partner, suit) || opponentsOf(view.seat).some((s) => isVoid(k, s, suit))) continue;
      return [sortByDiscardPreference(cards, ctx)[0] as Card];
    }
  }

  // 3. Low card from the shortest side suit, keeping points, pairs and suits opponents can ruff.
  const faces = new Map<string, number>();
  for (const c of view.hand) faces.set(faceKey(c), (faces.get(faceKey(c)) ?? 0) + 1);
  const leadWeight = (c: Card): number => {
    const suit = getEffectiveSuit(c, ctx);
    return (
      (suit === "trump" ? 500 : 0) +
      (pointValue(c) > 0 ? 50 : 0) +
      ((faces.get(faceKey(c)) ?? 0) > 1 ? 20 : 0) +
      (opponentsOf(view.seat).some((s) => isVoid(k, s, suit)) ? 30 : 0) +
      (bySuit.get(suit)?.length ?? 0) * 3 +
      getCardStrength(c, ctx)
    );
  };
  const single = view.hand.slice().sort((a, b) => leadWeight(a) - leadWeight(b) || (a.id < b.id ? -1 : 1))[0] as Card;
  // In two-deck mode a low pair is a better lead than splitting it.
  if (rules.allowPairs && (faces.get(faceKey(single)) ?? 0) > 1) {
    return view.hand.filter((c) => faceKey(c) === faceKey(single)).slice(0, 2);
  }
  return [single];
}

// ---------------------------------------------------------------- following

function combinations<T>(pool: readonly T[], m: number, limit: number): T[][] | null {
  let count = 1;
  for (let i = 0; i < m; i++) count = (count * (pool.length - i)) / (i + 1);
  if (count > limit) return null;
  const out: T[][] = [];
  const pick = (start: number, acc: T[]): void => {
    if (acc.length === m) {
      out.push(acc.slice());
      return;
    }
    for (let i = start; i < pool.length; i++) {
      acc.push(pool[i] as T);
      pick(i + 1, acc);
      acc.pop();
    }
  };
  pick(0, []);
  return out;
}

/** Legal follows worth considering: every legal play when that is cheap to enumerate, plus the hint helpers' plays. */
function followCandidates(hand: readonly Card[], lead: LeadAnalysis, ctx: TrumpContext, rules: PlayerGameView["rules"]): Card[][] {
  const n = lead.cards.length;
  const inSuit = hand.filter((c) => getEffectiveSuit(c, ctx) === lead.suit);
  const raw: Card[][] = [
    suggestFollow(hand, lead, ctx, rules),
    suggestFollow(hand, lead, ctx, rules, { preferRuff: true }),
    suggestFollow(hand, lead, ctx, rules, { preferPoints: true }),
  ];
  const fixed = inSuit.length >= n ? [] : inSuit;
  const pool = inSuit.length >= n ? inSuit : hand.filter((c) => getEffectiveSuit(c, ctx) !== lead.suit);
  // Enumerate over distinct faces only; physical copies are interchangeable.
  const distinct: Card[] = [];
  const faceCount = new Map<string, number>();
  for (const c of pool) {
    const used = faceCount.get(faceKey(c)) ?? 0;
    if (used < n) distinct.push(c);
    faceCount.set(faceKey(c), used + 1);
  }
  for (const combo of combinations(distinct, n - fixed.length, 400) ?? []) raw.push([...fixed, ...combo]);

  const seen = new Set<string>();
  const out: Card[][] = [];
  for (const cards of raw) {
    const key = cards.map(faceKey).sort().join(",");
    if (seen.has(key) || validateFollow(hand, cards, lead, ctx, rules) !== null) continue;
    seen.add(key);
    out.push(cards);
  }
  return out;
}

/** Could `seat` (still to play) take the trick away from `winning`? */
function canOvertake(seat: Seat, winning: readonly Card[], lead: LeadAnalysis, k: Knowledge, rules: PlayerGameView["rules"]): boolean {
  const { ctx, unseen } = k;
  const winSuit = getEffectiveSuit(winning[0] as Card, ctx);
  const top = decompose(winning, ctx, rules)[0];
  if (!top) return false;
  if (isVoid(k, seat, lead.suit)) {
    if (lead.suit === "trump") return false;
    if (winSuit !== "trump") return countSuit(unseen, "trump", ctx) >= winning.length;
    return canBeatComponent(unseen, top, ctx);
  }
  // A player holding the led suit must follow it, so cannot ruff; same-suit plays never beat a throw.
  if (winSuit !== lead.suit || lead.kind === "throw") return false;
  return canBeatComponent(unseen, top, ctx);
}

function spendCost(cards: readonly Card[], hand: readonly Card[], ctx: TrumpContext): number {
  let cost = 0;
  for (const c of cards) {
    const strength = getCardStrength(c, ctx);
    cost += getEffectiveSuit(c, ctx) === "trump" ? 3 + 0.4 * strength : 0.25 * strength;
    const copiesInHand = hand.filter((h) => faceKey(h) === faceKey(c)).length;
    const copiesPlayed = cards.filter((p) => faceKey(p) === faceKey(c)).length;
    if (copiesInHand > 1 && copiesPlayed === 1) cost += 2; // breaks a pair
  }
  return cost;
}

function scoreFollow(view: PlayerGameView, k: Knowledge, lead: LeadAnalysis, cards: Card[]): number {
  const trick = view.currentTrick as NonNullable<PlayerGameView["currentTrick"]>;
  const me = view.seat;
  const plays: TrickPlay[] = [...trick.plays, { seat: me, cards }];
  const winner = plays[determineTrickWinner(plays, k.ctx, view.rules)] as TrickPlay;
  const after: Seat[] = [];
  for (let i = 1; i <= 3 - trick.plays.length; i++) after.push(seatAfter(me, i));

  let winChance: number;
  if (teamOf(winner.seat) === teamOf(me)) {
    const threatened = after.some((s) => teamOf(s) !== teamOf(me) && canOvertake(s, winner.cards, lead, k, view.rules));
    winChance = threatened ? 0.35 : 1;
  } else {
    winChance = after.includes(partnerOf(me)) ? 0.35 : 0;
  }
  const points = totalPoints(plays.flatMap((p) => p.cards));
  let value = (2 * winChance - 1) * points;
  if (view.hand.length === cards.length) {
    // Final trick: 抠底 doubles the buried points for the attackers.
    const kitty = view.buried
      ? totalPoints(view.buried)
      : (totalPoints(k.unseen) * view.rules.kittySize) / Math.max(1, k.unseen.length);
    value += (2 * winChance - 1) * 2 * kitty;
  }
  return value - spendCost(cards, view.hand, k.ctx);
}

function chooseFollow(view: PlayerGameView, k: Knowledge, lead: LeadAnalysis): Card[] {
  let best: { cards: Card[]; score: number } | null = null;
  for (const cards of followCandidates(view.hand, lead, k.ctx, view.rules)) {
    const score = scoreFollow(view, k, lead, cards);
    if (!best || score > best.score) best = { cards, score };
  }
  return best ? best.cards : suggestFollow(view.hand, lead, k.ctx, view.rules);
}

// ---------------------------------------------------------------- entry point

/** Next action for a bot in `view.seat`, or null if it has nothing to do right now. */
export function chooseBotCommand(view: PlayerGameView, rng: Rng, options: BotOptions = {}): PlayerCommand | null {
  const seat = view.seat;
  switch (view.phase) {
    case "DEALING_AND_DECLARING":
    case "KITTY_TRUMP_REVEAL":
    case "TRUMP_FINALIZATION": {
      const choice = chooseDeclaration(view, rng, options.declareChance ?? 0.35);
      if (choice) return { type: "DECLARE_TRUMP", seat, cardIds: choice.cards.map((c) => c.id) };
      if (botWantsRevolt(view)) return { type: "REVOLT", seat };
      if (view.phase === "TRUMP_FINALIZATION" && !view.finalizationPasses.includes(seat)) {
        return { type: "PASS_DECLARATION", seat };
      }
      return null;
    }
    case "DEALER_BURY": {
      if (botWantsRevolt(view)) return { type: "REVOLT", seat };
      if (seat !== view.dealer) return null;
      return { type: "BURY_CARDS", seat, cardIds: chooseBury(view, viewTrumpContext(view)).map((c) => c.id) };
    }
    case "PLAYING": {
      if (view.turn !== seat || !view.currentTrick) return null;
      const ctx = viewTrumpContext(view);
      const leadPlay = view.currentTrick.plays[0];
      if (!leadPlay) {
        const cards = options.leadSinglesOnly
          ? [sortByDiscardPreference(view.hand, ctx)[0] as Card]
          : chooseLead(view, gatherKnowledge(view), options.throwChance !== 0);
        return { type: "PLAY_CARDS", seat, cardIds: cards.map((c) => c.id) };
      }
      const analysis = analyzeLead(leadPlay.cards, ctx, view.rules);
      if (!analysis.ok) return null;
      const cards = chooseFollow(view, gatherKnowledge(view), analysis.lead);
      return { type: "PLAY_CARDS", seat, cardIds: cards.map((c) => c.id) };
    }
    default:
      return null;
  }
}
