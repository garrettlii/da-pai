/**
 * Seats are numbered counter-clockwise: 0 = North, 1 = West, 2 = South, 3 = East.
 * Partners sit opposite each other. Team A = North + South, Team B = West + East.
 */

export type Seat = 0 | 1 | 2 | 3;
export type Team = "A" | "B";

export const SEATS: readonly Seat[] = [0, 1, 2, 3];
export const TEAMS: readonly Team[] = ["A", "B"];
export const SEAT_NAMES: Record<Seat, string> = { 0: "North", 1: "West", 2: "South", 3: "East" };

export function isSeat(value: unknown): value is Seat {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

export function nextSeat(seat: Seat): Seat {
  return ((seat + 1) % 4) as Seat;
}

/** Seat `offset` positions counter-clockwise from `seat`. */
export function seatAfter(seat: Seat, offset: number): Seat {
  return ((((seat + offset) % 4) + 4) % 4) as Seat;
}

export function partnerOf(seat: Seat): Seat {
  return ((seat + 2) % 4) as Seat;
}

export function teamOf(seat: Seat): Team {
  return seat % 2 === 0 ? "A" : "B";
}

export function otherTeam(team: Team): Team {
  return team === "A" ? "B" : "A";
}

export function seatsOfTeam(team: Team): [Seat, Seat] {
  return team === "A" ? [0, 2] : [1, 3];
}
