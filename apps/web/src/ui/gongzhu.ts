import { rankIndex, type StandardCard, type Suit } from "@shengji/game-engine";
import { scorePile, scoringPiles, type GongzhuTrick } from "@shengji/game-engine/gongzhu";

/** Black and red alternate so neighbouring suits never blur together. */
const SUIT_ORDER: Record<Suit, number> = { spades: 0, hearts: 1, clubs: 2, diamonds: 3 };

export function sortGongzhuHand(cards: readonly StandardCard[]): StandardCard[] {
  return [...cards].sort((a, b) => SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || rankIndex(b.rank) - rankIndex(a.rank));
}

export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/** What the last trick did to its winner's round score. */
export function lastTrickDelta(tricks: readonly GongzhuTrick[]): number {
  const last = tricks.at(-1);
  if (!last) return 0;
  const score = (upTo: readonly GongzhuTrick[]) => scorePile(scoringPiles(upTo)[last.winner]!).total;
  return score(tricks) - score(tricks.slice(0, -1));
}
