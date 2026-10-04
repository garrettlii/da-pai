/**
 * Card domain model.
 *
 * Every physical card has a unique `id`. Two physical copies of the same
 * printed card (two-deck mode) share a `face` key (see {@link faceKey}); only
 * cards with identical faces can form a pair.
 */

export const SUITS = ["clubs", "diamonds", "hearts", "spades"] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"] as const;
export type Rank = (typeof RANKS)[number];

export type JokerKind = "small" | "big";

export interface StandardCard {
  id: string;
  deckIndex: number;
  kind: "standard";
  suit: Suit;
  rank: Rank;
}

export interface JokerCard {
  id: string;
  deckIndex: number;
  kind: "joker";
  joker: JokerKind;
}

export type Card = StandardCard | JokerCard;

const SUIT_LETTER: Record<Suit, string> = {
  clubs: "C",
  diamonds: "D",
  hearts: "H",
  spades: "S",
};

export const SUIT_SYMBOL: Record<Suit, string> = {
  clubs: "♣",
  diamonds: "♦",
  hearts: "♥",
  spades: "♠",
};

export const SUIT_NAME: Record<Suit, string> = {
  clubs: "Clubs",
  diamonds: "Diamonds",
  hearts: "Hearts",
  spades: "Spades",
};

export function isSuit(value: unknown): value is Suit {
  return typeof value === "string" && (SUITS as readonly string[]).includes(value);
}

export function rankIndex(rank: Rank): number {
  return RANKS.indexOf(rank);
}

export function standardCard(suit: Suit, rank: Rank, deckIndex = 0): StandardCard {
  return { id: `${deckIndex}-${rank}${SUIT_LETTER[suit]}`, deckIndex, kind: "standard", suit, rank };
}

export function jokerCard(joker: JokerKind, deckIndex = 0): JokerCard {
  return { id: `${deckIndex}-${joker === "big" ? "BJ" : "SJ"}`, deckIndex, kind: "joker", joker };
}

/** Builds `deckCount` standard 54-card decks (52 cards + small joker + big joker). */
export function createDeck(deckCount: number): Card[] {
  const cards: Card[] = [];
  for (let d = 0; d < deckCount; d++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) cards.push(standardCard(suit, rank, d));
    }
    cards.push(jokerCard("small", d));
    cards.push(jokerCard("big", d));
  }
  return cards;
}

/**
 * Identity of the printed card, ignoring which physical deck it came from.
 * Two cards form a pair iff their face keys are equal. Standard faces are
 * rank + suit letter ("10H", "JS"); jokers are "SJ" / "BJ". Standard keys
 * always end in C/D/H/S, so they can never collide with joker keys.
 */
export function faceKey(card: Card): string {
  return card.kind === "joker" ? (card.joker === "big" ? "BJ" : "SJ") : `${card.rank}${SUIT_LETTER[card.suit]}`;
}

/** Point value: 5 → 5, 10 → 10, K → 10, everything else 0. Independent of trump/level. */
export function pointValue(card: Card): number {
  if (card.kind === "joker") return 0;
  if (card.rank === "5") return 5;
  if (card.rank === "10" || card.rank === "K") return 10;
  return 0;
}

export function totalPoints(cards: readonly Card[]): number {
  let sum = 0;
  for (const c of cards) sum += pointValue(c);
  return sum;
}

export function isJoker(card: Card): card is JokerCard {
  return card.kind === "joker";
}

export function cardLabel(card: Card): string {
  if (card.kind === "joker") return card.joker === "big" ? "Big Joker" : "Small Joker";
  return `${card.rank}${SUIT_SYMBOL[card.suit]}`;
}

/**
 * Parses compact notation used in tests and debug tools, e.g. "7H", "10S",
 * "AD", "SJ" (small joker), "BJ" (big joker). An optional "#n" suffix selects
 * the physical deck: "7H#1".
 */
export function parseCard(text: string): Card {
  const [body, deckPart] = text.trim().split("#");
  const deckIndex = deckPart === undefined ? 0 : Number(deckPart);
  if (!body || Number.isNaN(deckIndex)) throw new Error(`Bad card notation: ${text}`);
  const upper = body.toUpperCase();
  if (upper === "SJ") return jokerCard("small", deckIndex);
  if (upper === "BJ") return jokerCard("big", deckIndex);
  const suitLetter = upper.slice(-1);
  const rank = upper.slice(0, -1) as Rank;
  const suit = (Object.keys(SUIT_LETTER) as Suit[]).find((s) => SUIT_LETTER[s] === suitLetter);
  if (!suit || !(RANKS as readonly string[]).includes(rank)) throw new Error(`Bad card notation: ${text}`);
  return standardCard(suit, rank, deckIndex);
}

/** Parses a whitespace-separated list of card notations. */
export function parseCards(text: string): Card[] {
  return text
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .map(parseCard);
}
