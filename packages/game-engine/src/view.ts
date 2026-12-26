/**
 * Per-player projection of the authoritative state. This is the ONLY shape
 * that may be sent to a client.
 *
 * Visible: own hand, public plays/history, declaration cards, kitty cards
 * revealed during 翻底牌, hand counts, trump, levels, roles, score.
 * Never visible: opponents' (or partner's) cards, deck order, the buried
 * kitty (except to the dealer, or to all on 抠底), which opponent or hidden
 * card defeated a throw.
 */
import type { Card, Rank, Suit } from "./cards.js";
import type { Declaration } from "./declaration.js";
import { attackingTeam, canRevolt, declareRank, handSizeToDeal, isTrumpLocked } from "./game.js";
import type { RuleSet } from "./rules.js";
import type { Seat, Team } from "./seats.js";
import type { CompletedTrick, GamePhase, GameState, RoundResult, ThrowFailure, Trick, TrumpResolution } from "./state.js";

export interface PlayerGameView {
  seat: Seat;
  revision: number;
  phase: GamePhase;
  rules: RuleSet;
  teamLevels: Record<Team, Rank>;
  roundNumber: number;
  /** Provisional until someone declares when `dealerByDeclaration` is set. */
  dealer: Seat;
  /** 抢庄 (first round, or after a 造反): whoever's declaration sets trump takes the deal. */
  dealerByDeclaration: boolean;
  /** Times this round was redealt (nobody declared, or a 造反). */
  redeals: number;
  defendingTeam: Team;
  attackingTeam: Team;
  /** This round's level; the viewer's own team level while the deal is still up for grabs (抢庄). */
  levelRank: Rank;
  /** Rank this player may declare trump with (differs per team while the deal can be stolen). */
  declareRank: Rank;
  /** 造反: this player may force a redeal right now. */
  canRevolt: boolean;
  trumpSuit: Suit | null;
  trump: TrumpResolution | null;
  trumpLocked: boolean;
  declaration: Declaration | null;
  declarationHistory: Declaration[];
  finalizationPasses: Seat[];
  dealtCount: number;
  totalToDeal: number;
  hand: Card[];
  handCounts: [number, number, number, number];
  /** Kitty cards turned face up during 翻底牌 (public history). */
  revealedKitty: Card[];
  /** The buried kitty; only the dealer ever receives it here. */
  buried: Card[] | null;
  currentTrick: Trick | null;
  completedTricks: CompletedTrick[];
  turn: Seat | null;
  attackerPoints: number;
  lastThrowFailure: ThrowFailure | null;
  roundResult: RoundResult | null;
  roundHistory: RoundResult[];
  matchWinner: Team | null;
}

function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function getPlayerView(state: GameState, seat: Seat): PlayerGameView {
  const round = state.round;
  const isDealer = seat === state.dealer;
  return copy({
    seat,
    revision: state.revision,
    phase: state.phase,
    rules: state.rules,
    teamLevels: state.teamLevels,
    roundNumber: state.roundNumber,
    dealer: state.dealer,
    dealerByDeclaration: round.dealerByDeclaration,
    redeals: round.redeals,
    defendingTeam: state.defendingTeam,
    attackingTeam: attackingTeam(state),
    levelRank: round.trump ? state.levelRank : declareRank(state, seat),
    declareRank: declareRank(state, seat),
    canRevolt: canRevolt(state, seat),
    trumpSuit: round.trump?.suit ?? null,
    trump: round.trump,
    trumpLocked: isTrumpLocked(state),
    declaration: round.declaration,
    declarationHistory: round.declarationHistory,
    finalizationPasses: round.finalizationPasses,
    dealtCount: round.dealtCount,
    totalToDeal: handSizeToDeal(state.rules),
    hand: round.hands[seat],
    handCounts: [round.hands[0].length, round.hands[1].length, round.hands[2].length, round.hands[3].length],
    revealedKitty: round.kitty.slice(0, round.kittyRevealedCount),
    buried: isDealer && round.buried.length > 0 ? round.buried : null,
    currentTrick: round.currentTrick,
    completedTricks: round.completedTricks,
    turn: round.turn,
    attackerPoints: round.attackerPoints,
    lastThrowFailure: round.lastThrowFailure,
    roundResult: round.result,
    roundHistory: state.roundHistory,
    matchWinner: state.matchWinner,
  });
}
