/**
 * Command-driven state machine. `applyCommand` is pure: it never mutates its
 * input and returns either a new state plus public events, or a rule
 * violation. Every command validates the current phase.
 *
 * Round flow:
 *   DEALING_AND_DECLARING ──(deal complete)──┬─ trump locked ──────────────┐
 *        │ (declarations any time)           ├─ two-deck single declared ─ TRUMP_FINALIZATION
 *        │                                   ├─ nobody declared ─ KITTY_TRUMP_REVEAL
 *        │                                   └─ nobody declared, first round (抢庄) ─ TRUMP_FINALIZATION
 *        │                                        as a last call: a declaration takes the deal,
 *        │                                        otherwise the cards are redealt
 *   First round (抢庄): no dealer is fixed in advance. Whoever's declaration ends
 *        up setting trump becomes the dealer and their team defends; a pair
 *        反主 by another player takes the deal over.
 *   KITTY_TRUMP_REVEAL: reveal kitty one card at a time; a level card or the
 *        suit-frequency fallback locks trump; a hand declaration stops the
 *        reveal (a two-deck single still gets a TRUMP_FINALIZATION window).
 *   TRUMP_FINALIZATION: pair overrides allowed until all four pass or the
 *        server finalizes (timeout).
 *   造反: between the end of dealing and the bury, a player with too few points
 *        may revolt: the cards are redealt and the deal is up for grabs (抢庄)
 *        again, each team declaring with its own level.
 *   → dealer picks up the kitty → DEALER_BURY → PLAYING → ROUND_SCORING
 *   → START_NEXT_ROUND (roles swap only if the attackers took over) … → MATCH_COMPLETE.
 *
 * House-rule interpretations not spelled out in GAMERULES.md (documented in
 * README): cards are dealt starting with the dealer (North while the first
 * deal is up for grabs); the dealer leads the first trick; a level card
 * revealed from the kitty locks trump immediately.
 */
import { createDeck, totalPoints, type Card, type Rank } from "./cards.js";
import { checkDeclaration, isDeclarationLocked, type Declaration } from "./declaration.js";
import { violation, type RuleViolation } from "./errors.js";
import { levelCardSuit, resolveKittySuitByFrequency } from "./kitty.js";
import { advanceLevel } from "./levels.js";
import type { TrumpContext } from "./ranking.js";
import { shuffle, type Rng } from "./rng.js";
import { getRuleSet, type DeckMode, type RuleSet } from "./rules.js";
import { kittyScore, nextDealer, roundOutcome } from "./scoring.js";
import { nextSeat, otherTeam, seatAfter, teamOf, type Seat, type Team } from "./seats.js";
import type { CompletedTrick, GamePhase, GameState, RoundResult, RoundState, TrumpResolution } from "./state.js";
import { evaluateThrow } from "./throws.js";
import { analyzeLead, determineTrickWinner, validateFollow } from "./trick.js";

export type GameCommand =
  | { type: "DEAL_CARD" }
  | { type: "DEAL_ALL" }
  | { type: "DECLARE_TRUMP"; seat: Seat; cardIds: string[] }
  | { type: "PASS_DECLARATION"; seat: Seat }
  | { type: "REVOLT"; seat: Seat }
  | { type: "FINALIZE_TRUMP" }
  | { type: "ADVANCE_KITTY_REVEAL" }
  | { type: "BURY_CARDS"; seat: Seat; cardIds: string[] }
  | { type: "PLAY_CARDS"; seat: Seat; cardIds: string[] }
  | { type: "START_NEXT_ROUND" };

/** Commands a player may send (the server must check `seat` matches the sender). */
export type PlayerCommand = Extract<GameCommand, { seat: Seat }>;
/** Commands only the server (timers, host controls) may issue. */
export type SystemCommand = Exclude<GameCommand, { seat: Seat }>;

/** Every event is public: it never contains hidden card identities. */
export type GameEvent =
  | { type: "ROUND_STARTED"; roundNumber: number; dealer: Seat; defendingTeam: Team; levelRank: Rank }
  | { type: "CARD_DEALT"; seat: Seat }
  | { type: "DEALING_COMPLETE" }
  | { type: "TRUMP_DECLARED"; declaration: Declaration }
  /** 抢庄: a declaration gave this seat the deal (first round, or after a 造反). */
  | { type: "DEALER_CHANGED"; dealer: Seat; defendingTeam: Team }
  /** 抢庄: dealing ended with no declaration; last call before a redeal. */
  | { type: "NO_DECLARATION_YET" }
  | { type: "CARDS_REDEALT"; redeals: number }
  /** 造反: this seat forced a redeal; the deal is up for grabs again. */
  | { type: "REVOLTED"; seat: Seat }
  | { type: "DECLARATION_PASSED"; seat: Seat }
  | { type: "KITTY_REVEAL_STARTED" }
  | { type: "KITTY_CARD_REVEALED"; card: Card; index: number }
  | { type: "TRUMP_FINALIZED"; trump: TrumpResolution }
  | { type: "KITTY_PICKED_UP"; seat: Seat; count: number }
  | { type: "KITTY_BURIED"; seat: Seat; count: number }
  | { type: "THROW_FAILED"; seat: Seat; attempted: Card[]; forced: Card[] }
  | { type: "CARDS_PLAYED"; seat: Seat; cards: Card[]; lead: boolean }
  | { type: "TRICK_COMPLETED"; winner: Seat; points: number; attackersWon: boolean; attackerPoints: number }
  | { type: "ROUND_ENDED"; result: RoundResult }
  | { type: "MATCH_WON"; team: Team };

export type CommandResult = { ok: true; state: GameState; events: GameEvent[] } | { ok: false; error: RuleViolation };

export interface CommandContext {
  /**
   * Required unless `deck` is given by START_NEXT_ROUND, and by a redeal
   * (REVOLT, or FINALIZE_TRUMP / the last PASS_DECLARATION with nobody declared).
   */
  rng?: Rng;
  /** Explicit deck order for the next round (tests / debug tools). */
  deck?: Card[];
}

export interface CreateGameOptions {
  deckMode: DeckMode;
  /** Shuffles the first deck; required unless `deck` is given. */
  rng?: Rng;
  /** Explicit deck order for round 1 (tests / debug tools). */
  deck?: Card[];
  /**
   * First-round dealer. Default `"steal"` (抢庄): whoever's declaration sets
   * trump takes the deal; requires both teams at the same level. A fixed seat
   * makes round 1 behave like every later round (tests, crafted scenarios).
   */
  firstDealer?: Seat | "steal";
  /** Starting levels (debug); both default to 2. */
  teamLevels?: Partial<Record<Team, Rank>>;
}

export function trumpContext(state: GameState): TrumpContext {
  return { levelRank: state.levelRank, trumpSuit: state.round.trump?.suit ?? null };
}

export function handSizeToDeal(rules: RuleSet): number {
  return rules.cardsPerPlayer * 4;
}

/** Seat receiving the i-th dealt card: one at a time, counter-clockwise from the first seat dealt. */
export function dealSeat(dealStart: Seat, index: number): Seat {
  return seatAfter(dealStart, index);
}

function resolveDeck(rules: RuleSet, deck: Card[] | undefined, rng: Rng | undefined): Card[] | RuleViolation {
  const fresh = createDeck(rules.deckCount);
  if (deck) {
    const expected = new Set(fresh.map((c) => c.id));
    const given = new Set(deck.map((c) => c.id));
    if (deck.length !== fresh.length || given.size !== deck.length || [...given].some((id) => !expected.has(id))) {
      throw new Error("Preset deck must be a permutation of the full deck");
    }
    return deck.slice();
  }
  if (!rng) return violation("MISSING_RNG", "A random source is required to shuffle.");
  return shuffle(fresh, rng);
}

function newRound(rules: RuleSet, deck: Card[], dealStart: Seat, dealerByDeclaration: boolean): RoundState {
  return {
    deck,
    dealStart,
    dealerByDeclaration,
    redeals: 0,
    dealtCount: 0,
    hands: [[], [], [], []],
    kitty: deck.slice(handSizeToDeal(rules)),
    kittyRevealedCount: 0,
    declaration: null,
    declarationHistory: [],
    trump: null,
    finalizationPasses: [],
    buried: [],
    currentTrick: null,
    completedTricks: [],
    attackerPoints: 0,
    turn: null,
    lastThrowFailure: null,
    result: null,
  };
}

export function createGame(options: CreateGameOptions): GameState {
  const rules = getRuleSet(options.deckMode);
  const deck = resolveDeck(rules, options.deck, options.rng);
  if (!Array.isArray(deck)) throw new Error(deck.message);
  const teamLevels: Record<Team, Rank> = { A: "2", B: "2", ...options.teamLevels };
  const firstDealer = options.firstDealer ?? "steal";
  const steal = firstDealer === "steal";
  if (steal && teamLevels.A !== teamLevels.B) throw new Error("Stealing the first deal requires both teams at the same level");
  // While the deal is up for grabs, North stands in as provisional dealer (dealing starts there).
  const dealer: Seat = steal ? 0 : firstDealer;
  const defendingTeam = teamOf(dealer);
  return {
    rules,
    revision: 0,
    phase: "DEALING_AND_DECLARING",
    teamLevels,
    roundNumber: 1,
    dealer,
    defendingTeam,
    levelRank: teamLevels[defendingTeam],
    matchWinner: null,
    roundHistory: [],
    round: newRound(rules, deck, dealer, steal),
  };
}

export function attackingTeam(state: GameState): Team {
  return otherTeam(state.defendingTeam);
}

/** The rank `seat` may declare with: while the deal can be stolen (抢庄), each team plays for its own level. */
export function declareRank(state: GameState, seat: Seat): Rank {
  return state.round.dealerByDeclaration ? state.teamLevels[teamOf(seat)] : state.levelRank;
}

const REVOLT_PHASES: ReadonlySet<GamePhase> = new Set(["KITTY_TRUMP_REVEAL", "TRUMP_FINALIZATION", "DEALER_BURY"]);

/** 造反: judged on the cards held right now, so the dealer's hand includes the kitty once picked up. */
export function canRevolt(state: GameState, seat: Seat): boolean {
  return REVOLT_PHASES.has(state.phase) && totalPoints(state.round.hands[seat]) <= state.rules.revoltMaxHandPoints;
}

export function isTrumpLocked(state: GameState): boolean {
  const trump = state.round.trump;
  if (!trump) return false;
  if (trump.source !== "declaration") return true;
  return isDeclarationLocked(state.round.declaration, state.rules);
}

/** Deep copy of plain JSON state, so commands can work on a private draft. */
function cloneState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

/** Resolves card ids against a hand, rejecting duplicates and unknown ids. */
function cardsFromHand(hand: readonly Card[], cardIds: readonly string[]): { ok: true; cards: Card[] } | { ok: false; error: RuleViolation } {
  if (new Set(cardIds).size !== cardIds.length) return { ok: false, error: violation("DUPLICATE_CARD", "A card was selected twice.") };
  const cards: Card[] = [];
  for (const id of cardIds) {
    const card = hand.find((c) => c.id === id);
    if (!card) return { ok: false, error: violation("CARD_NOT_IN_HAND", "That card is not in your hand.") };
    cards.push(card);
  }
  return { ok: true, cards };
}

function removeFromHand(hand: Card[], cards: readonly Card[]): void {
  for (const card of cards) {
    const idx = hand.findIndex((c) => c.id === card.id);
    if (idx >= 0) hand.splice(idx, 1);
  }
}

function wrongPhase(state: GameState): RuleViolation {
  return violation("WRONG_PHASE", `That action is not allowed during ${state.phase}.`);
}

type Events = GameEvent[];

function dealOne(state: GameState, events: Events): void {
  const round = state.round;
  const card = round.deck[round.dealtCount] as Card;
  const seat = dealSeat(round.dealStart, round.dealtCount);
  round.hands[seat].push(card);
  round.dealtCount++;
  events.push({ type: "CARD_DEALT", seat });
}

function completeDealing(state: GameState, events: Events): void {
  events.push({ type: "DEALING_COMPLETE" });
  if (state.round.trump) {
    if (isTrumpLocked(state)) finalizeTrump(state, events);
    else {
      state.phase = "TRUMP_FINALIZATION";
      state.round.finalizationPasses = [];
    }
  } else if (state.round.dealerByDeclaration) {
    // 抢庄: no kitty reveal. Last call to declare, then redeal.
    state.phase = "TRUMP_FINALIZATION";
    state.round.finalizationPasses = [];
    events.push({ type: "NO_DECLARATION_YET" });
  } else {
    state.phase = "KITTY_TRUMP_REVEAL";
    events.push({ type: "KITTY_REVEAL_STARTED" });
  }
}

/** Shuffle and deal again with the deal up for grabs (抢庄). */
function redeal(state: GameState, ctx: CommandContext): RuleViolation | null {
  const deck = resolveDeck(state.rules, ctx.deck, ctx.rng);
  if (!Array.isArray(deck)) return deck;
  const redeals = state.round.redeals + 1;
  state.round = newRound(state.rules, deck, state.round.dealStart, true);
  state.round.redeals = redeals;
  state.phase = "DEALING_AND_DECLARING";
  return null;
}

function handleRevolt(state: GameState, seat: Seat, ctx: CommandContext, events: Events): RuleViolation | null {
  if (!REVOLT_PHASES.has(state.phase)) return wrongPhase(state);
  if (!canRevolt(state, seat)) {
    const max = state.rules.revoltMaxHandPoints;
    return violation("CANNOT_REVOLT", max === 0 ? "You can only revolt with no points in your hand." : `You can only revolt with ${max} points or fewer in your hand.`);
  }
  const error = redeal(state, ctx);
  if (!error) events.push({ type: "REVOLTED", seat });
  return error;
}

/** Trump is final: the dealer picks up the whole kitty (revealed cards included) and must bury. */
function finalizeTrump(state: GameState, events: Events): void {
  const round = state.round;
  if (!round.trump) throw new Error("finalizeTrump without trump");
  events.push({ type: "TRUMP_FINALIZED", trump: round.trump });
  round.hands[state.dealer].push(...round.kitty);
  events.push({ type: "KITTY_PICKED_UP", seat: state.dealer, count: round.kitty.length });
  state.phase = "DEALER_BURY";
  round.turn = state.dealer;
}

function handleDeclare(state: GameState, seat: Seat, cardIds: string[], events: Events): RuleViolation | null {
  const phase = state.phase;
  if (phase !== "DEALING_AND_DECLARING" && phase !== "KITTY_TRUMP_REVEAL" && phase !== "TRUMP_FINALIZATION") return wrongPhase(state);
  const round = state.round;
  const taken = cardsFromHand(round.hands[seat], cardIds);
  if (!taken.ok) return taken.error;
  if (round.trump && round.trump.source !== "declaration") {
    return violation("TRUMP_ALREADY_LOCKED", "Trump was already determined by the kitty.");
  }
  const check = checkDeclaration(taken.cards, round.declaration, declareRank(state, seat), state.rules);
  if (!check.ok) return check.error;
  const declaration: Declaration = { seat, kind: check.kind, suit: check.suit, cards: taken.cards };
  round.declaration = declaration;
  round.declarationHistory.push(declaration);
  round.trump = { source: "declaration", suit: check.suit };
  events.push({ type: "TRUMP_DECLARED", declaration });
  if (round.dealerByDeclaration && (round.declarationHistory.length === 1 || state.dealer !== seat)) {
    // 抢庄: the declaration that sets trump takes the deal; the declarer's team defends.
    state.dealer = seat;
    state.defendingTeam = teamOf(seat);
    state.levelRank = state.teamLevels[state.defendingTeam];
    events.push({ type: "DEALER_CHANGED", dealer: seat, defendingTeam: state.defendingTeam });
  }

  if (phase === "DEALING_AND_DECLARING") return null; // dealing continues
  if (isTrumpLocked(state)) finalizeTrump(state, events);
  else {
    // A two-deck single during 翻底牌: stop revealing, allow a brief pair-override window.
    state.phase = "TRUMP_FINALIZATION";
    round.finalizationPasses = [];
  }
  return null;
}

function handlePass(state: GameState, seat: Seat, ctx: CommandContext, events: Events): RuleViolation | null {
  if (state.phase !== "TRUMP_FINALIZATION") return wrongPhase(state);
  const passes = state.round.finalizationPasses;
  if (passes.includes(seat)) return violation("ALREADY_PASSED", "You already passed.");
  passes.push(seat);
  events.push({ type: "DECLARATION_PASSED", seat });
  if (passes.length === 4) return closeFinalization(state, ctx, events);
  return null;
}

/** End of the 反主 / last-call window: finalize trump, or redeal if nobody declared (抢庄). */
function closeFinalization(state: GameState, ctx: CommandContext, events: Events): RuleViolation | null {
  if (!state.round.trump) {
    const error = redeal(state, ctx);
    if (!error) events.push({ type: "CARDS_REDEALT", redeals: state.round.redeals });
    return error;
  }
  finalizeTrump(state, events);
  return null;
}

function handleKittyReveal(state: GameState, events: Events): RuleViolation | null {
  if (state.phase !== "KITTY_TRUMP_REVEAL") return wrongPhase(state);
  const round = state.round;
  const index = round.kittyRevealedCount;
  const card = round.kitty[index] as Card;
  round.kittyRevealedCount++;
  events.push({ type: "KITTY_CARD_REVEALED", card, index });
  const suit = levelCardSuit(card, state.levelRank);
  if (suit) {
    round.trump = { source: "kitty-level-card", suit, card };
    finalizeTrump(state, events);
  } else if (round.kittyRevealedCount === round.kitty.length) {
    const freq = resolveKittySuitByFrequency(round.kitty);
    round.trump = { source: "kitty-frequency", suit: freq.suit, counts: freq.counts, tiedSuits: freq.tiedSuits };
    finalizeTrump(state, events);
  }
  return null;
}

function handleBury(state: GameState, seat: Seat, cardIds: string[], events: Events): RuleViolation | null {
  if (state.phase !== "DEALER_BURY") return wrongPhase(state);
  if (seat !== state.dealer) return violation("NOT_DEALER", "Only the dealer buries the kitty.");
  const size = state.rules.kittySize;
  if (cardIds.length !== size) return violation("MUST_BURY_EXACT_COUNT", `Select exactly ${size} cards to bury.`);
  const round = state.round;
  const taken = cardsFromHand(round.hands[seat], cardIds);
  if (!taken.ok) return taken.error;
  removeFromHand(round.hands[seat], taken.cards);
  round.buried = taken.cards;
  events.push({ type: "KITTY_BURIED", seat, count: size });
  state.phase = "PLAYING";
  round.currentTrick = { leader: state.dealer, plays: [] };
  round.turn = state.dealer;
  return null;
}

function handlePlay(state: GameState, seat: Seat, cardIds: string[], events: Events): RuleViolation | null {
  if (state.phase !== "PLAYING") return wrongPhase(state);
  const round = state.round;
  const trick = round.currentTrick;
  if (!trick || round.turn !== seat) return violation("NOT_YOUR_TURN", "It is not your turn.");
  const hand = round.hands[seat];
  if (cardIds.length === 0) return violation("NO_CARDS", "Select at least one card.");
  const taken = cardsFromHand(hand, cardIds);
  if (!taken.ok) return taken.error;
  const ctx = trumpContext(state);
  let cards = taken.cards;
  const leadPlay = trick.plays[0];

  if (!leadPlay) {
    const analysis = analyzeLead(cards, ctx, state.rules);
    if (!analysis.ok) return analysis.error;
    round.lastThrowFailure = null;
    if (analysis.lead.kind === "throw") {
      const evaluation = evaluateThrow(analysis.lead, seat, round.hands, ctx);
      if (!evaluation.ok) {
        const forced = evaluation.forced.cards;
        round.lastThrowFailure = { seat, attempted: cards, forced };
        events.push({ type: "THROW_FAILED", seat, attempted: cards, forced });
        cards = forced;
      }
    }
  } else {
    const analysis = analyzeLead(leadPlay.cards, ctx, state.rules);
    if (!analysis.ok) throw new Error("Corrupt trick: invalid lead");
    const error = validateFollow(hand, cards, analysis.lead, ctx, state.rules);
    if (error) return error;
  }

  removeFromHand(hand, cards);
  trick.plays.push({ seat, cards });
  events.push({ type: "CARDS_PLAYED", seat, cards, lead: !leadPlay });
  if (trick.plays.length < 4) {
    round.turn = nextSeat(seat);
    return null;
  }
  completeTrick(state, events);
  return null;
}

function completeTrick(state: GameState, events: Events): void {
  const round = state.round;
  const trick = round.currentTrick;
  if (!trick) throw new Error("completeTrick without trick");
  const ctx = trumpContext(state);
  const winnerIndex = determineTrickWinner(trick.plays, ctx, state.rules);
  const winner = (trick.plays[winnerIndex] as { seat: Seat }).seat;
  const points = totalPoints(trick.plays.flatMap((p) => p.cards));
  const attackersWon = teamOf(winner) !== state.defendingTeam;
  if (attackersWon) round.attackerPoints += points;
  const completed: CompletedTrick = { ...trick, winner, points, attackersWon };
  round.completedTricks.push(completed);
  events.push({ type: "TRICK_COMPLETED", winner, points, attackersWon, attackerPoints: round.attackerPoints });
  if (round.hands.every((h) => h.length === 0)) {
    endRound(state, completed, events);
  } else {
    round.currentTrick = { leader: winner, plays: [] };
    round.turn = winner;
  }
}

function endRound(state: GameState, finalTrick: CompletedTrick, events: Events): void {
  const round = state.round;
  const attackers = attackingTeam(state);
  const attackersWonFinalTrick = finalTrick.attackersWon;
  const kitty = kittyScore(round.buried, attackersWonFinalTrick, state.rules);
  const finalAttackScore = round.attackerPoints + kitty.bonus;
  const { defendersHeld, levels } = roundOutcome(finalAttackScore, state.rules);
  const gained = defendersHeld ? 0 : levels;
  const advance = advanceLevel(state.teamLevels[attackers], gained);
  state.teamLevels[attackers] = advance.to;
  const defenderAdvance = advanceLevel(state.teamLevels[state.defendingTeam], defendersHeld ? levels : 0);
  state.teamLevels[state.defendingTeam] = defenderAdvance.to;
  // Must defend Ace: only defenders who hold while at A win the match.
  const matchWinner = defendersHeld && defenderAdvance.from === "A" ? state.defendingTeam : null;
  const result: RoundResult = {
    roundNumber: state.roundNumber,
    dealer: state.dealer,
    defendingTeam: state.defendingTeam,
    attackingTeam: attackers,
    trumpSuit: (round.trump as TrumpResolution).suit,
    levelRank: state.levelRank,
    capturedPoints: round.attackerPoints,
    finalTrickWinner: finalTrick.winner,
    attackersWonFinalTrick,
    revealedKitty: attackersWonFinalTrick ? round.buried.slice() : null,
    kittyPoints: attackersWonFinalTrick ? kitty.kittyPoints : null,
    kittyMultiplier: kitty.multiplier,
    kittyBonus: kitty.bonus,
    finalAttackScore,
    threshold: state.rules.baseAttackScore,
    defendersHeld,
    levelsGained: gained,
    attackingLevelBefore: advance.from,
    attackingLevelAfter: advance.to,
    defenderLevelsGained: defenderAdvance.levelsGained,
    defendingLevelBefore: defenderAdvance.from,
    defendingLevelAfter: defenderAdvance.to,
    nextDefendingTeam: defendersHeld ? state.defendingTeam : attackers,
    nextAttackingTeam: defendersHeld ? attackers : state.defendingTeam,
    nextDealer: nextDealer(state.dealer, defendersHeld),
    matchWinner,
  };
  round.result = result;
  round.currentTrick = null;
  round.turn = null;
  state.roundHistory.push(result);
  events.push({ type: "ROUND_ENDED", result });
  if (matchWinner) {
    state.matchWinner = matchWinner;
    state.phase = "MATCH_COMPLETE";
    events.push({ type: "MATCH_WON", team: matchWinner });
  } else {
    state.phase = "ROUND_SCORING";
  }
}

function handleNextRound(state: GameState, ctx: CommandContext, events: Events): RuleViolation | null {
  if (state.phase !== "ROUND_SCORING") return wrongPhase(state);
  const deck = resolveDeck(state.rules, ctx.deck, ctx.rng);
  if (!Array.isArray(deck)) return deck;
  const result = state.round.result as RoundResult;
  state.defendingTeam = result.nextDefendingTeam;
  state.dealer = result.nextDealer;
  state.levelRank = state.teamLevels[state.defendingTeam];
  state.roundNumber++;
  state.round = newRound(state.rules, deck, state.dealer, false);
  state.phase = "DEALING_AND_DECLARING";
  events.push({ type: "ROUND_STARTED", roundNumber: state.roundNumber, dealer: state.dealer, defendingTeam: state.defendingTeam, levelRank: state.levelRank });
  return null;
}

function dispatch(state: GameState, command: GameCommand, ctx: CommandContext, events: Events): RuleViolation | null {
  switch (command.type) {
    case "DEAL_CARD":
      if (state.phase !== "DEALING_AND_DECLARING") return wrongPhase(state);
      dealOne(state, events);
      if (state.round.dealtCount === handSizeToDeal(state.rules)) completeDealing(state, events);
      return null;
    case "DEAL_ALL":
      if (state.phase !== "DEALING_AND_DECLARING") return wrongPhase(state);
      while (state.round.dealtCount < handSizeToDeal(state.rules)) dealOne(state, []);
      completeDealing(state, events);
      return null;
    case "DECLARE_TRUMP":
      return handleDeclare(state, command.seat, command.cardIds, events);
    case "PASS_DECLARATION":
      return handlePass(state, command.seat, ctx, events);
    case "REVOLT":
      return handleRevolt(state, command.seat, ctx, events);
    case "FINALIZE_TRUMP":
      if (state.phase !== "TRUMP_FINALIZATION") return wrongPhase(state);
      return closeFinalization(state, ctx, events);
    case "ADVANCE_KITTY_REVEAL":
      return handleKittyReveal(state, events);
    case "BURY_CARDS":
      return handleBury(state, command.seat, command.cardIds, events);
    case "PLAY_CARDS":
      return handlePlay(state, command.seat, command.cardIds, events);
    case "START_NEXT_ROUND":
      return handleNextRound(state, ctx, events);
  }
}

export function applyCommand(state: GameState, command: GameCommand, ctx: CommandContext = {}): CommandResult {
  if (state.phase === "MATCH_COMPLETE") return { ok: false, error: wrongPhase(state) };
  const draft = cloneState(state);
  const events: GameEvent[] = [];
  const error = dispatch(draft, command, ctx, events);
  if (error) return { ok: false, error };
  draft.revision = state.revision + 1;
  return { ok: true, state: draft, events };
}
