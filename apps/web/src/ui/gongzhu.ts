import { useEffect, useState } from "react";
import { rankIndex, type Seat, type StandardCard, type Suit } from "@shengji/game-engine";
import { cardWeight, isClover, isPig, isSheep, scorePile, scoringPiles, type GongzhuTrick, type GongzhuView } from "@shengji/game-engine/gongzhu";
import type { TableMeta } from "@shengji/shared";
import { playerDisplayName } from "./labels";

/** Black and red alternate so neighbouring suits never blur together. */
const SUIT_ORDER: Record<Suit, number> = { spades: 0, hearts: 1, clubs: 2, diamonds: 3 };

export function sortGongzhuHand(cards: readonly StandardCard[]): StandardCard[] {
  return [...cards].sort((a, b) => SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || rankIndex(b.rank) - rankIndex(a.rank));
}

/** Bots already wear a robot face, so the "(bot)" suffix only eats space. */
export function shortName(meta: TableMeta, seat: Seat, zhOnly: boolean): string {
  return playerDisplayName(meta, seat, zhOnly).replace(/ \((bot|电脑)\)$/, "");
}

export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/** Text colour on the felt: weight is bad (rose), relief is good (green). */
export const weightTone = (n: number): string => (n > 0 ? "text-rose-300" : n < 0 ? "text-emerald-300" : "text-white/60");

export function specialEmoji(card: StandardCard): string | null {
  return isPig(card) ? "🐷" : isSheep(card) ? "🐑" : isClover(card) ? "🍀" : null;
}

/** Short tag for a card's effect, e.g. "+50"; null for cards that do nothing. */
export function weightTag(card: StandardCard): string | null {
  if (isClover(card)) return "×2";
  const weight = cardWeight(card);
  return weight === 0 ? null : signed(weight);
}

export interface TrickOutcome {
  kind: "pig" | "sheep" | "clover" | "allHearts" | "points" | "quiet";
  /** What the trick did to the winner's round score. */
  delta: number;
}

export function trickOutcome(tricks: readonly GongzhuTrick[]): TrickOutcome {
  const last = tricks.at(-1);
  if (!last) return { kind: "quiet", delta: 0 };
  const cards = last.plays.map((p) => p.card);
  const before = scorePile(scoringPiles(tricks.slice(0, -1))[last.winner]!);
  const after = scorePile(scoringPiles(tricks)[last.winner]!);
  const delta = after.total - before.total;
  const kind =
    after.allHearts && !before.allHearts ? "allHearts" : cards.some(isPig) ? "pig" : cards.some(isSheep) ? "sheep" : cards.some(isClover) ? "clover" : delta !== 0 ? "points" : "quiet";
  return { kind, delta };
}

/**
 * A finished trick stays on the table ("hold"), then travels to its winner
 * ("collect"), even if the server has already moved on. `skip` cuts it short
 * when the local player leads the next trick right away.
 */
export type TrickStage = "idle" | "hold" | "collect";
export const COLLECT_MS = 480;

export function useTrickStage(view: GongzhuView | null, outcome: TrickOutcome, skip: boolean): TrickStage {
  const round = view?.roundNumber ?? 0;
  const count = view?.completedTricks.length ?? 0;
  const [seen, setSeen] = useState({ round, count });
  const [stage, setStage] = useState<TrickStage>("idle");
  if (seen.round !== round || seen.count !== count) {
    setSeen({ round, count });
    // Only animate tricks finished while watching, not the backlog after a reconnect.
    setStage(seen.round === round && count > seen.count ? "hold" : "idle");
  } else if (skip && stage !== "idle") {
    setStage("idle");
  }
  const holdMs = outcome.kind === "quiet" || outcome.kind === "points" ? 750 : 1300;
  useEffect(() => {
    if (stage === "idle") return;
    const timer = setTimeout(() => setStage(stage === "hold" ? "collect" : "idle"), stage === "hold" ? holdMs : COLLECT_MS);
    return () => clearTimeout(timer);
  }, [stage, round, count, holdMs]);
  return stage;
}

/** Phone vibration where supported (not on iPhones). */
export function buzz(pattern: number | number[]): void {
  navigator.vibrate?.(pattern);
}

/** A card this player has sent and the server has not confirmed yet. */
export interface PendingPlay {
  cardId: string;
  round: number;
}

/** The unconfirmed card while it is still in the hand. The next round may deal the same card again, so the round must match. */
export function findPending(view: Pick<GongzhuView, "hand" | "roundNumber">, pending: PendingPlay | null): StandardCard | null {
  return pending?.round === view.roundNumber ? (view.hand.find((c) => c.id === pending.cardId) ?? null) : null;
}
