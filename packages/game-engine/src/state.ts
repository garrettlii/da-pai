/**
 * Authoritative game state. This structure contains hidden information
 * (all hands, deck order, buried kitty) and must never be sent to clients;
 * use getPlayerView() instead.
 */
import type { Card, Rank, Suit } from "./cards.js";
import type { Declaration } from "./declaration.js";
import type { RuleSet } from "./rules.js";
import type { Seat, Team } from "./seats.js";

export type GamePhase =
  | "DEALING_AND_DECLARING"
  | "KITTY_TRUMP_REVEAL"
  | "TRUMP_FINALIZATION"
  | "DEALER_BURY"
  | "PLAYING"
  | "ROUND_SCORING"
  | "MATCH_COMPLETE";

export type TrumpResolution =
  | { source: "declaration"; suit: Suit }
  | { source: "kitty-level-card"; suit: Suit; card: Card }
  | { source: "kitty-frequency"; suit: Suit; counts: Record<Suit, number>; tiedSuits: Suit[] };

export interface TrickPlay {
  seat: Seat;
  cards: Card[];
}

export interface Trick {
  leader: Seat;
  plays: TrickPlay[];
}

export interface CompletedTrick extends Trick {
  winner: Seat;
  points: number;
  /** Points went to the attackers (they won the trick). */
  attackersWon: boolean;
}

/** Public record of a failed 甩牌: what was attempted and what was forced. */
export interface ThrowFailure {
  seat: Seat;
  attempted: Card[];
  forced: Card[];
}

export interface RoundResult {
  roundNumber: number;
  dealer: Seat;
  defendingTeam: Team;
  attackingTeam: Team;
  trumpSuit: Suit;
  levelRank: Rank;
  /** Points captured in tricks by the attackers. */
  capturedPoints: number;
  finalTrickWinner: Seat;
  attackersWonFinalTrick: boolean;
  /** The buried kitty, revealed only on 抠底 (attackers won the final trick). */
  revealedKitty: Card[] | null;
  /** Kitty point value, public only when the kitty is revealed. */
  kittyPoints: number | null;
  kittyMultiplier: number;
  kittyBonus: number;
  finalAttackScore: number;
  threshold: number;
  /** Defenders gain levels when finalAttackScore is at or below this. */
  shutoutMaxAttackScore: number;
  levelsGained: number;
  attackingLevelBefore: Rank;
  attackingLevelAfter: Rank;
  defenderLevelsGained: number;
  defendingLevelBefore: Rank;
  defendingLevelAfter: Rank;
  /** True when either team advanced past Ace (see matchWinner). */
  passedAce: boolean;
  nextDefendingTeam: Team;
  nextAttackingTeam: Team;
  nextDealer: Seat;
  matchWinner: Team | null;
}

export interface RoundState {
  /** Full shuffled deck for this round: hand cards in deal order, then the kitty. Hidden. */
  deck: Card[];
  /** First seat to receive a card: the dealer, or North while the first deal is still up for grabs. */
  dealStart: Seat;
  /**
   * 抢庄 — first round of the match only. There is no dealer yet: whoever's
   * declaration ends up setting trump (including a pair 反主) becomes the
   * dealer and their team defends. If nobody declares, the cards are redealt
   * instead of revealing the kitty.
   */
  dealerByDeclaration: boolean;
  /** How many times this round was redealt because nobody declared. */
  redeals: number;
  /** Number of hand cards dealt so far. */
  dealtCount: number;
  hands: [Card[], Card[], Card[], Card[]];
  /** Original kitty in reveal order. Hidden except the revealed prefix during 翻底牌. */
  kitty: Card[];
  kittyRevealedCount: number;
  declaration: Declaration | null;
  declarationHistory: Declaration[];
  trump: TrumpResolution | null;
  /** Seats that passed during TRUMP_FINALIZATION. */
  finalizationPasses: Seat[];
  /** The dealer's buried cards (扣底). Hidden from everyone but the dealer. */
  buried: Card[];
  currentTrick: Trick | null;
  completedTricks: CompletedTrick[];
  attackerPoints: number;
  turn: Seat | null;
  lastThrowFailure: ThrowFailure | null;
  result: RoundResult | null;
}

export interface GameState {
  rules: RuleSet;
  /** Incremented on every accepted command. */
  revision: number;
  phase: GamePhase;
  teamLevels: Record<Team, Rank>;
  roundNumber: number;
  dealer: Seat;
  defendingTeam: Team;
  levelRank: Rank;
  matchWinner: Team | null;
  roundHistory: RoundResult[];
  round: RoundState;
}
