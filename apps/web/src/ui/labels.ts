import {
  otherTeam,
  SEAT_NAMES,
  SUIT_NAME,
  SUIT_SYMBOL,
  teamOf,
  type Card,
  type GamePhase,
  type PlayerGameView,
  type Seat,
  type Suit,
  type Team,
} from "@shengji/game-engine";
import type { TableMeta } from "@shengji/shared";

export const SEAT_NAME_ZH: Record<Seat, string> = {
  0: "北",
  1: "西",
  2: "南",
  3: "东",
};

export const SUIT_NAME_ZH: Record<Suit, string> = {
  clubs: "梅花",
  diamonds: "方块",
  hearts: "红桃",
  spades: "黑桃",
};

export const TEAM_NAME_ZH: Record<Team, string> = {
  A: "甲队",
  B: "乙队",
};

export function seatName(seat: Seat, zhOnly = false): string {
  return zhOnly ? SEAT_NAME_ZH[seat] : SEAT_NAMES[seat];
}

/**
 * Formats a player's display name, translating default English seat/bot names
 * when `zhOnly` is active while preserving custom player names.
 */
export function playerDisplayName(meta: TableMeta | undefined, seat: Seat, zhOnly = false): string {
  const seatInfo = meta?.seats[seat];
  const raw = seatInfo?.name;
  if (!zhOnly) return raw ?? SEAT_NAMES[seat];
  if (!raw || raw === SEAT_NAMES[seat]) return SEAT_NAME_ZH[seat];
  if (raw === `Bot ${SEAT_NAMES[seat]}` || raw === `${SEAT_NAMES[seat]} (bot)`) {
    return `${SEAT_NAME_ZH[seat]} (电脑)`;
  }
  if (raw === `Player ${SEAT_NAMES[seat]}`) return `玩家 ${SEAT_NAME_ZH[seat]}`;
  if (raw === "You") return "你";
  return raw;
}

export function suitLabel(suit: Suit, zhOnly = false): string {
  return `${SUIT_SYMBOL[suit]} ${zhOnly ? SUIT_NAME_ZH[suit] : SUIT_NAME[suit]}`;
}

export function suitName(suit: Suit, zhOnly = false): string {
  return zhOnly ? SUIT_NAME_ZH[suit] : SUIT_NAME[suit];
}

export function isRedSuit(suit: Suit): boolean {
  return suit === "hearts" || suit === "diamonds";
}

export function cardText(card: Card, zhOnly = false): string {
  if (card.kind === "joker") {
    if (zhOnly) return card.joker === "big" ? "大王" : "小王";
    return card.joker === "big" ? "Big Joker" : "Small Joker";
  }
  return `${card.rank}${SUIT_SYMBOL[card.suit]}`;
}

export function cardsText(cards: readonly Card[], zhOnly = false): string {
  return cards.map((c) => cardText(c, zhOnly)).join(" ");
}

export const PHASE_LABEL: Record<GamePhase, string> = {
  DEALING_AND_DECLARING: "Dealing · 亮主",
  KITTY_TRUMP_REVEAL: "翻底牌 · Kitty reveal",
  TRUMP_FINALIZATION: "反主 window",
  DEALER_BURY: "扣底 · Burying",
  PLAYING: "Playing",
  ROUND_SCORING: "Round over",
  MATCH_COMPLETE: "Match over",
};

export const PHASE_LABEL_ZH: Record<GamePhase, string> = {
  DEALING_AND_DECLARING: "发牌 · 亮主",
  KITTY_TRUMP_REVEAL: "翻底牌",
  TRUMP_FINALIZATION: "反主窗口",
  DEALER_BURY: "扣底",
  PLAYING: "出牌中",
  ROUND_SCORING: "本局结束",
  MATCH_COMPLETE: "全胜结束",
};

/** 抢庄 (first round, or after a 造反): nobody has declared yet, so there is no dealer or defending team yet. */
export function isDealUpForGrabs(view: { dealerByDeclaration: boolean; declaration: unknown }): boolean {
  return view.dealerByDeclaration && view.declaration === null;
}

/** 抢庄: the card(s) that take the deal. After a 造反 the two teams may be at different levels. */
export function stealTarget(view: PlayerGameView, zhOnly = false): string {
  const mine = view.teamLevels[teamOf(view.seat)];
  const theirs = view.teamLevels[otherTeam(teamOf(view.seat))];
  if (mine === theirs) return mine;
  return zhOnly ? `${mine}（你方）或 ${theirs}（对方）` : `${mine} (your team) or ${theirs} (theirs)`;
}

export type RelativePosition = "bottom" | "right" | "top" | "left";

/** Play is counter-clockwise, so the next player sits on your right. */
export function relativePosition(me: Seat, seat: Seat): RelativePosition {
  const offset = (seat - me + 4) % 4;
  return (["bottom", "right", "top", "left"] as const)[offset] as RelativePosition;
}
