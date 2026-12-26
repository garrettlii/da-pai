/** Gong Zhu state machine: a pure reducer, like the Sheng Ji one but with a single play phase. */
import { createDeck, rankIndex, type StandardCard, type Suit } from "../cards.js";
import { violation, type RuleViolation } from "../errors.js";
import { shuffle, type Rng } from "../rng.js";
import { nextSeat, SEATS, type Seat } from "../seats.js";
import { isPig, isScoringCard, scorePile } from "./scoring.js";

export type GongzhuPhase = "PLAYING" | "ROUND_OVER";

export interface GongzhuPlay {
  seat: Seat;
  card: StandardCard;
}

export interface GongzhuTrick {
  plays: GongzhuPlay[];
  winner: Seat;
}

/** One number per seat, indexed by seat. */
export type PerSeat = [number, number, number, number];

export interface GongzhuState {
  revision: number;
  roundNumber: number;
  phase: GongzhuPhase;
  hands: StandardCard[][];
  /** Who led the first trick, and why the round starts there. */
  firstLeader: Seat;
  /** Null once the round is over. */
  turn: Seat | null;
  currentTrick: GongzhuPlay[];
  completedTricks: GongzhuTrick[];
  /** Running totals over all finished rounds. */
  totals: PerSeat;
  /** Each finished round's scores, oldest first. */
  history: PerSeat[];
}

export type GongzhuCommand = { type: "PLAY_CARD"; seat: Seat; cardId: string } | { type: "START_NEXT_ROUND" };

export type GongzhuEvent =
  | { type: "ROUND_STARTED"; roundNumber: number; leader: Seat }
  | { type: "CARD_PLAYED"; seat: Seat; card: StandardCard }
  | { type: "TRICK_COMPLETED"; trick: GongzhuTrick }
  | { type: "ROUND_ENDED"; scores: PerSeat };

export type GongzhuResult = { ok: true; state: GongzhuState; events: GongzhuEvent[] } | { ok: false; error: RuleViolation };

export function createGongzhuDeck(): StandardCard[] {
  return createDeck(1).filter((c): c is StandardCard => c.kind === "standard");
}

/** `deck` presets the deal (tests): card i goes to seat i mod 4. */
export function createGongzhuGame(options: { rng: Rng; deck?: StandardCard[] }): GongzhuState {
  const hands = dealHands(options.deck ?? shuffle(createGongzhuDeck(), options.rng));
  const leader = SEATS.find((s) => hands[s]!.some((c) => c.suit === "spades" && c.rank === "2")) ?? 0;
  return {
    revision: 0,
    roundNumber: 1,
    phase: "PLAYING",
    hands,
    firstLeader: leader,
    turn: leader,
    currentTrick: [],
    completedTricks: [],
    totals: [0, 0, 0, 0],
    history: [],
  };
}

function dealHands(deck: readonly StandardCard[]): StandardCard[][] {
  return SEATS.map((s) => deck.filter((_, i) => i % 4 === s));
}

/** Cards that may be played: the led suit if the hand has any, otherwise everything. */
export function legalCards(hand: readonly StandardCard[], ledSuit: Suit | null): StandardCard[] {
  const inSuit = hand.filter((c) => c.suit === ledSuit);
  return inSuit.length > 0 ? inSuit : [...hand];
}

/** The play currently taking the trick: the highest card of the led suit. */
export function winningPlay(plays: readonly GongzhuPlay[]): GongzhuPlay | null {
  const led = plays[0]?.card.suit;
  return plays.reduce<GongzhuPlay | null>(
    (best, p) => (p.card.suit === led && (!best || rankIndex(p.card.rank) > rankIndex(best.card.rank)) ? p : best),
    null,
  );
}

/** Scoring cards each seat has taken in the given tricks. */
export function scoringPiles(tricks: readonly GongzhuTrick[]): StandardCard[][] {
  return SEATS.map((s) => tricks.filter((t) => t.winner === s).flatMap((t) => t.plays.map((p) => p.card).filter(isScoringCard)));
}

export function applyGongzhuCommand(state: GongzhuState, command: GongzhuCommand, deps: { rng: Rng; deck?: StandardCard[] }): GongzhuResult {
  return command.type === "PLAY_CARD" ? playCard(state, command.seat, command.cardId) : startNextRound(state, deps);
}

function playCard(state: GongzhuState, seat: Seat, cardId: string): GongzhuResult {
  if (state.phase !== "PLAYING") return { ok: false, error: violation("WRONG_PHASE", "The round is over.") };
  if (state.turn !== seat) return { ok: false, error: violation("NOT_YOUR_TURN", "It is not your turn.") };
  const hand = state.hands[seat]!;
  const card = hand.find((c) => c.id === cardId);
  if (!card) return { ok: false, error: violation("CARD_NOT_IN_HAND", "You do not hold that card.") };
  const led = state.currentTrick[0]?.card.suit ?? null;
  if (!legalCards(hand, led).includes(card)) return { ok: false, error: violation("MUST_FOLLOW_SUIT", `You must follow ${led}.`) };

  const hands = state.hands.map((h, s) => (s === seat ? h.filter((c) => c !== card) : h));
  const plays = [...state.currentTrick, { seat, card }];
  const events: GongzhuEvent[] = [{ type: "CARD_PLAYED", seat, card }];
  const next: GongzhuState = { ...state, revision: state.revision + 1, hands, currentTrick: plays, turn: nextSeat(seat) };
  if (plays.length < 4) return { ok: true, state: next, events };

  const trick: GongzhuTrick = { plays, winner: winningPlay(plays)!.seat };
  next.completedTricks = [...state.completedTricks, trick];
  next.currentTrick = [];
  next.turn = trick.winner;
  events.push({ type: "TRICK_COMPLETED", trick });

  if (hands.every((h) => h.length === 0)) {
    const scores = scoringPiles(next.completedTricks).map((pile) => scorePile(pile).total) as PerSeat;
    next.phase = "ROUND_OVER";
    next.turn = null;
    next.totals = state.totals.map((t, s) => t + scores[s]!) as PerSeat;
    next.history = [...state.history, scores];
    events.push({ type: "ROUND_ENDED", scores });
  }
  return { ok: true, state: next, events };
}

function startNextRound(state: GongzhuState, deps: { rng: Rng; deck?: StandardCard[] }): GongzhuResult {
  if (state.phase !== "ROUND_OVER") return { ok: false, error: violation("WRONG_PHASE", "The round is not over.") };
  // Every card is played each round, so someone always took the pig.
  const leader = state.completedTricks.find((t) => t.plays.some((p) => isPig(p.card)))!.winner;
  const roundNumber = state.roundNumber + 1;
  return {
    ok: true,
    state: {
      ...state,
      revision: state.revision + 1,
      roundNumber,
      phase: "PLAYING",
      hands: dealHands(deps.deck ?? shuffle(createGongzhuDeck(), deps.rng)),
      firstLeader: leader,
      turn: leader,
      currentTrick: [],
      completedTricks: [],
    },
    events: [{ type: "ROUND_STARTED", roundNumber, leader }],
  };
}
