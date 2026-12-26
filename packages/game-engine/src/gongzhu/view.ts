import type { StandardCard } from "../cards.js";
import type { Seat } from "../seats.js";
import type { GongzhuState } from "./game.js";

/** What one player may see: everything on the table, but only their own hand. */
export interface GongzhuView extends Omit<GongzhuState, "hands"> {
  seat: Seat;
  hand: StandardCard[];
  handCounts: number[];
}

export function getGongzhuView(state: GongzhuState, seat: Seat): GongzhuView {
  const { hands, ...open } = state;
  return { ...open, seat, hand: [...hands[seat]!], handCounts: hands.map((h) => h.length) };
}
