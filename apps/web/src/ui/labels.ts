import {
  SEAT_NAMES,
  SUIT_NAME,
  SUIT_SYMBOL,
  seatsOfTeam,
  type Card,
  type GamePhase,
  type Seat,
  type Suit,
  type Team,
} from "@shengji/game-engine";

export function seatName(seat: Seat): string {
  return SEAT_NAMES[seat];
}

export function teamLabel(team: Team): string {
  const [a, b] = seatsOfTeam(team);
  return `Team ${team} (${SEAT_NAMES[a][0]}+${SEAT_NAMES[b][0]})`;
}

export function suitLabel(suit: Suit): string {
  return `${SUIT_SYMBOL[suit]} ${SUIT_NAME[suit]}`;
}

export function isRedSuit(suit: Suit): boolean {
  return suit === "hearts" || suit === "diamonds";
}

export function cardText(card: Card): string {
  if (card.kind === "joker") return card.joker === "big" ? "Big Joker" : "Small Joker";
  return `${card.rank}${SUIT_SYMBOL[card.suit]}`;
}

export function cardsText(cards: readonly Card[]): string {
  return cards.map(cardText).join(" ");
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

/** 抢庄: first round, nobody has declared yet, so there is no dealer or defending team yet. */
export function isDealUpForGrabs(view: { dealerByDeclaration: boolean; declaration: unknown }): boolean {
  return view.dealerByDeclaration && view.declaration === null;
}

export type RelativePosition = "bottom" | "right" | "top" | "left";

/** Play is counter-clockwise, so the next player sits on your right. */
export function relativePosition(me: Seat, seat: Seat): RelativePosition {
  const offset = (seat - me + 4) % 4;
  return (["bottom", "right", "top", "left"] as const)[offset] as RelativePosition;
}
