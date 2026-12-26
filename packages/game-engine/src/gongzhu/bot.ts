/**
 * Gong Zhu bot. Plays the legal card with the lowest expected cost, judged only
 * from the player's own view: what the trick would do to its pile, how likely it
 * is to take the trick, and how glad it is to be rid of the card.
 */
import { rankIndex, SUITS, type StandardCard, type Suit } from "../cards.js";
import { seatAfter, SEATS, type Seat } from "../seats.js";
import { createGongzhuDeck, legalCards, scoringPiles, winningPlay } from "./game.js";
import { cardWeight, isClover, isPig, isSheep, scorePile } from "./scoring.js";
import type { GongzhuView } from "./view.js";

interface Knowledge {
  piles: StandardCard[][];
  /** Cards in the other three hands, by suit. */
  unseen: Record<Suit, StandardCard[]>;
  unseenCount: number;
  /** Suits each seat has shown it no longer holds. */
  voids: Set<Suit>[];
  /** Another player still holds it. */
  pigOut: boolean;
  sheepOut: boolean;
  /** Another player holding every heart taken so far, and enough of them to be going for all thirteen. */
  sweeper: Seat | null;
}

/** Hearts in one pile, with none anywhere else, before the bots treat it as a sweep. */
const SWEEP_ALERT = 6;
/** What breaking (or not feeding) a sweep is worth. */
const SWEEP_STAKES = 60;

function observe(view: GongzhuView): Knowledge {
  const tricks = [...view.completedTricks.map((t) => t.plays), view.currentTrick];
  const seen = new Set([...view.hand, ...tricks.flat().map((p) => p.card)].map((c) => c.id));
  const hidden = createGongzhuDeck().filter((c) => !seen.has(c.id));
  const voids = SEATS.map(() => new Set<Suit>());
  for (const plays of tricks) for (const p of plays) if (p.card.suit !== plays[0]!.card.suit) voids[p.seat]!.add(plays[0]!.card.suit);
  const piles = scoringPiles(view.completedTricks);
  const hearts = piles.map((pile) => pile.filter((c) => c.suit === "hearts").length);
  return {
    piles,
    sweeper: SEATS.find((s) => s !== view.seat && hearts[s]! >= SWEEP_ALERT && hearts.every((n, other) => other === s || n === 0)) ?? null,
    unseen: Object.fromEntries(SUITS.map((s) => [s, hidden.filter((c) => c.suit === s)])) as Knowledge["unseen"],
    unseenCount: hidden.length,
    voids,
    pigOut: hidden.some(isPig),
    sheepOut: hidden.some(isSheep),
  };
}

/** What taking these cards would add to a pile's score. */
function gain(pile: readonly StandardCard[], cards: readonly StandardCard[]): number {
  return scorePile([...pile, ...cards]).total - scorePile(pile).total;
}

/** How much the bot wants a card out of its hand; negative means it would rather keep it. */
function burden(card: StandardCard, hand: readonly StandardCard[], know: Knowledge): number {
  const height = rankIndex(card.rank);
  if (isPig(card)) return 60;
  if (isSheep(card)) return -60;
  if (isClover(card)) return 8;
  if (card.suit === "spades") {
    if (know.pigOut && height > rankIndex("Q")) return 35;
    // Low spades protect a pig, ace or king in the same hand.
    const guarding = hand.some((c) => c.suit === "spades" && (isPig(c) || (know.pigOut && rankIndex(c.rank) > rankIndex("Q"))));
    return guarding ? -4 : height * 0.6;
  }
  if (card.suit === "diamonds" && know.sheepOut && height > rankIndex("J")) return -6;
  if (card.suit === "hearts") return cardWeight(card) * 0.35 + height * 0.6;
  return height * 0.6;
}

function cost(card: StandardCard, view: GongzhuView, know: Knowledge): number {
  const plays = [...view.currentTrick, { seat: view.seat, card }];
  const cards = plays.map((p) => p.card);
  const suit = cards[0]!.suit;
  const winner = winningPlay(plays)!.seat;
  const relief = burden(card, view.hand, know);

  if (winner !== view.seat) {
    const feeding = winner === know.sweeper && card.suit === "hearts";
    return -0.3 * gain(know.piles[winner]!, cards) - relief + (feeding ? SWEEP_STAKES : 0);
  }

  const later: Seat[] = [];
  for (let i = 1; i <= 4 - plays.length; i++) later.push(seatAfter(view.seat, i));
  const inSuit = know.unseen[suit];
  const higher = inSuit.filter((c) => rankIndex(c.rank) > rankIndex(card.rank)).length;
  const overtaken = inSuit.length > 0 ? 0.75 * (higher / inSuit.length) : 0;

  let win = 1;
  let trash = 0;
  for (const seat of later) {
    const share = view.handCounts[seat]! / Math.max(1, know.unseenCount);
    const empty = know.voids[seat]!.has(suit) ? 1 : (1 - share) ** inSuit.length;
    win *= 1 - (1 - empty) * overtaken;
    // Off-suit, they unload the pig or a heart; in suit, they add whatever the suit carries.
    trash += empty * ((know.pigOut && suit !== "spades" ? PIG_DUMP : 0) + (know.unseen.hearts.length > 0 && suit !== "hearts" ? 15 : 0));
    if (suit === "hearts" && inSuit.length > 0) trash += (1 - empty) * (inSuit.reduce((sum, c) => sum + cardWeight(c), 0) / inSuit.length);
    if (suit === "spades" && know.pigOut && rankIndex(card.rank) > rankIndex("Q")) trash += 30;
    if (suit === "diamonds" && know.sheepOut && rankIndex(card.rank) > rankIndex("J")) trash -= 14;
  }
  // Leading spades below the queen drags the pig out of whoever holds it.
  const fishing = view.currentTrick.length === 0 && suit === "spades" && know.pigOut && rankIndex(card.rank) < rankIndex("Q") ? 14 : 0;
  // One heart in this pile ends somebody else's sweep.
  const breaking = know.sweeper !== null && cards.some((c) => c.suit === "hearts") ? SWEEP_STAKES : 0;
  return win * (gain(know.piles[view.seat]!, cards) + trash - breaking) - relief * 0.6 - fishing;
}

/** Expected damage from one void opponent while the pig is somewhere among the three of them. */
const PIG_DUMP = 33;

/** The bot's play; only valid when it is this seat's turn. */
export function chooseGongzhuCard(view: GongzhuView): StandardCard {
  const know = observe(view);
  const options = legalCards(view.hand, view.currentTrick[0]?.card.suit ?? null);
  const scored = options.map((card) => ({ card, cost: cost(card, view, know) }));
  return scored.reduce((best, s) => (s.cost < best.cost ? s : best)).card;
}
