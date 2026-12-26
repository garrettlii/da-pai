/** Gong Zhu card weights and round scoring (GONGZHU.md). Positive is bad: the lowest total is winning. */
import type { Rank, StandardCard } from "../cards.js";

export const PIG_WEIGHT = 100;
export const SHEEP_WEIGHT = -100;
export const ALL_HEARTS_SCORE = -200;
export const LONE_CLOVER_SCORE = -50;

const HEART_WEIGHT: Partial<Record<Rank, number>> = { A: 50, K: 40, Q: 30, J: 20, "10": 10, "9": 10, "8": 10, "7": 10, "6": 10, "5": 10 };

export const isPig = (c: StandardCard): boolean => c.suit === "spades" && c.rank === "Q";
export const isSheep = (c: StandardCard): boolean => c.suit === "diamonds" && c.rank === "J";
export const isClover = (c: StandardCard): boolean => c.suit === "clubs" && c.rank === "10";

/** Face weight of one card. The clover has none of its own: it only acts on the rest of the pile. */
export function cardWeight(card: StandardCard): number {
  if (isPig(card)) return PIG_WEIGHT;
  if (isSheep(card)) return SHEEP_WEIGHT;
  return card.suit === "hearts" ? (HEART_WEIGHT[card.rank] ?? 0) : 0;
}

/** Cards that matter to a pile: the pig, sheep, clover and every heart (the small ones count toward all thirteen). */
export function isScoringCard(card: StandardCard): boolean {
  return card.suit === "hearts" || isPig(card) || isSheep(card) || isClover(card);
}

export interface PileScore {
  heartCount: number;
  allHearts: boolean;
  /** Score of the hearts alone, −200 when all thirteen were taken. */
  hearts: number;
  pig: boolean;
  sheep: boolean;
  /** "double": doubles the rest; "alone": nothing to double, worth −50; null: not taken. */
  clover: "double" | "alone" | null;
  total: number;
}

export function scorePile(cards: readonly StandardCard[]): PileScore {
  const hearts = cards.filter((c) => c.suit === "hearts");
  const allHearts = hearts.length === 13;
  const heartScore = allHearts ? ALL_HEARTS_SCORE : hearts.reduce((sum, c) => sum + cardWeight(c), 0);
  const pig = cards.some(isPig);
  const sheep = cards.some(isSheep);
  const base = heartScore + (pig ? PIG_WEIGHT : 0) + (sheep ? SHEEP_WEIGHT : 0);
  // Not `base !== 0`: a pig and a sheep cancel out but are still points to double.
  const clover = cards.some(isClover) ? (pig || sheep || heartScore !== 0 ? "double" : "alone") : null;
  const total = clover === "double" ? base * 2 : clover === "alone" ? LONE_CLOVER_SCORE : base;
  return { heartCount: hearts.length, allHearts, hearts: heartScore, pig, sheep, clover, total };
}
