/**
 * GameTable — orchestration around one authoritative GameState.
 *
 * Owns the timers a live table needs (dealing pace, 翻底牌 reveal pace, the
 * pair-override window), drives bot seats, and gates the next round on
 * player readiness. Rule decisions stay in the engine; this class only
 * decides WHEN system commands are issued.
 *
 * Runs unchanged in Node (authoritative server) and in the browser (local
 * development mode).
 */
import {
  applyCommand,
  botWantsRevolt,
  chooseBotCommand,
  createGame,
  getEffectiveSuit,
  getPlayerView,
  partnerOf,
  SEATS,
  teamOf,
  totalPoints,
  type BotOptions,
  type Card,
  type DeckMode,
  type GameCommand,
  type GameEvent,
  type GameState,
  type PlayerCommand,
  type PlayerGameView,
  type Rng,
  type Seat,
} from "@shengji/game-engine";
import type { ErrorInfo, ReactionEmoji, SubmitResult, TableIntent } from "./protocol.js";
import { realScheduler, type Scheduler } from "./scheduler.js";

export interface TableTiming {
  /** Delay between dealt cards; 0 deals everything at once. */
  dealIntervalMs: number;
  /** Delay before each 翻底牌 reveal (players may declare in between). */
  kittyRevealIntervalMs: number;
  /** Pair-override window after a two-deck single (TRUMP_FINALIZATION). */
  finalizationWindowMs: number;
  /** Minimum time before a bot dealer buries, so players get a chance to revolt (造反). */
  revoltWindowMs: number;
  /** Bot "thinking" delay. */
  botDelayMs: number;
  /** Extra pause before a bot leads a new trick, so humans can see the last one. */
  trickPauseMs: number;
  /** Delay before an all-bot table starts the next round. */
  roundPauseMs: number;
}

export const DEFAULT_TIMING: TableTiming = {
  dealIntervalMs: 120,
  kittyRevealIntervalMs: 2200,
  finalizationWindowMs: 6000,
  revoltWindowMs: 4000,
  botDelayMs: 700,
  trickPauseMs: 1600,
  roundPauseMs: 3000,
};

/** Quick but still watchable; used by development servers and E2E tests. */
export const FAST_TIMING: TableTiming = {
  dealIntervalMs: 15,
  kittyRevealIntervalMs: 700,
  finalizationWindowMs: 2500,
  revoltWindowMs: 1000,
  botDelayMs: 150,
  trickPauseMs: 500,
  roundPauseMs: 800,
};

export const INSTANT_TIMING: TableTiming = {
  dealIntervalMs: 0,
  kittyRevealIntervalMs: 0,
  finalizationWindowMs: 0,
  revoltWindowMs: 0,
  botDelayMs: 0,
  trickPauseMs: 0,
  roundPauseMs: 0,
};

export interface TableUpdate {
  game: "sheng-ji";
  state: GameState;
  events: GameEvent[];
  /** A bot taunting the other team after this update (see {@link botTaunt}). */
  taunt?: BotTaunt;
}

export interface BotTaunt {
  seat: Seat;
  emoji: ReactionEmoji;
}

/** Chance (percent) a bot taunts after its team wins a trick with points. */
export const TAUNT_CHANCE = 20;
/** Higher chance when the team won by trumping and an opponent had to add points. */
export const RUFF_TAUNT_CHANCE = 50;

/**
 * Now and then, a bot on the team that just won a point trick mocks the
 * other team with a laugh or a (fake) cry. Only the trick winner or their
 * partner taunts, and only if that seat is a bot.
 */
export function botTaunt(state: GameState, events: readonly GameEvent[], isBot: (seat: Seat) => boolean, rng: Rng): BotTaunt | null {
  const done = events.find((e) => e.type === "TRICK_COMPLETED");
  const trick = state.round.completedTricks.at(-1);
  if (!done || done.type !== "TRICK_COMPLETED" || done.points === 0 || !trick) return null;
  const seat = [done.winner, partnerOf(done.winner)].find(isBot);
  if (seat === undefined) return null;
  const ctx = { levelRank: state.levelRank, trumpSuit: state.round.trump?.suit ?? null };
  const lead = trick.plays[0]?.cards[0];
  const winning = trick.plays.find((p) => p.seat === done.winner)?.cards ?? [];
  const ruffed = !!lead && getEffectiveSuit(lead, ctx) !== "trump" && winning.every((c) => getEffectiveSuit(c, ctx) === "trump");
  const opponentsPaid = trick.plays.some((p) => teamOf(p.seat) !== teamOf(done.winner) && totalPoints(p.cards) > 0);
  if (rng.nextInt(100) >= (ruffed && opponentsPaid ? RUFF_TAUNT_CHANCE : TAUNT_CHANCE)) return null;
  return { seat, emoji: rng.nextInt(2) === 0 ? "laugh" : "sad" };
}

export interface GameTableOptions {
  deckMode: DeckMode;
  /** Shuffles every round (crypto on the server, seeded in tests/debug). */
  rng: Rng;
  /** Randomness for bot decisions; defaults to `rng`. */
  botRng?: Rng;
  botSeats?: readonly Seat[];
  timing?: Partial<TableTiming>;
  scheduler?: Scheduler;
  /** First-round dealer; default "steal" (抢庄: whoever's declaration sets trump deals). */
  firstDealer?: Seat | "steal";
  /** Preset deck for round 1 (debug: forced hands). */
  initialDeck?: Card[];
  /** Start from a crafted state (debug: forced trump, final trick, …). */
  initialState?: GameState;
  /**
   * Chance per deal tick that a bot holding a level card declares. Default 0.08.
   * 0 (tutorial) leaves the race to the human and stops bots from revolting;
   * bots still declare in the last call so the round can start.
   */
  botDeclareChanceDuringDeal?: number;
}

interface TimerSlot {
  key: string;
  handle: unknown;
}


function error(code: string, message: string): SubmitResult {
  return { ok: false, error: { code, message } };
}

export class GameTable {
  readonly game = "sheng-ji";
  private state: GameState;
  private readonly rng: Rng;
  private readonly botRng: Rng;
  private readonly timing: TableTiming;
  private readonly scheduler: Scheduler;
  private readonly botSeats = new Set<Seat>();
  /** Disconnected humans count as ready between rounds (their turns still wait). */
  private readonly absentSeats = new Set<Seat>();
  private readonly ready = new Set<Seat>();
  private readonly listeners = new Set<(update: TableUpdate) => void>();
  private systemTimer: TimerSlot | null = null;
  private botTimer: TimerSlot | null = null;
  private started = false;
  private destroyed = false;
  private readonly botDealDeclare: BotOptions;

  constructor(options: GameTableOptions) {
    this.botDealDeclare = { declareChance: options.botDeclareChanceDuringDeal ?? 0.08 };
    this.rng = options.rng;
    this.botRng = options.botRng ?? options.rng;
    this.timing = { ...DEFAULT_TIMING, ...options.timing };
    this.scheduler = options.scheduler ?? realScheduler;
    for (const seat of options.botSeats ?? []) this.botSeats.add(seat);
    this.state =
      options.initialState ??
      createGame({ deckMode: options.deckMode, rng: options.rng, deck: options.initialDeck, firstDealer: options.firstDealer });
  }

  /** Begins timers/bots. Subscribe before calling so no update is missed. */
  start(): void {
    this.started = true;
    this.schedule();
  }

  subscribe(listener: (update: TableUpdate) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Authoritative state — server-side only, never send to clients. */
  getState(): GameState {
    return this.state;
  }

  getView(seat: Seat): PlayerGameView {
    return getPlayerView(this.state, seat);
  }

  /** The current state as an update without news (reconnects, seat changes). */
  snapshot(): TableUpdate {
    return { game: this.game, state: this.state, events: [] };
  }

  /** The host may close the game once the match is won. */
  canEnd(): boolean {
    return this.state.phase === "MATCH_COMPLETE";
  }

  getReadySeats(): Seat[] {
    return SEATS.filter((s) => this.ready.has(s));
  }

  isBot(seat: Seat): boolean {
    return this.botSeats.has(seat);
  }

  setBot(seat: Seat, isBot: boolean): void {
    if (isBot) this.botSeats.add(seat);
    else this.botSeats.delete(seat);
    this.reschedule();
  }

  setPresent(seat: Seat, present: boolean): void {
    if (present) this.absentSeats.delete(seat);
    else this.absentSeats.add(seat);
    this.reschedule();
  }

  /** Handles an intent from the player in `seat`. */
  submit(seat: Seat, intent: TableIntent, expectedRevision?: number): SubmitResult {
    if (this.destroyed) return error("ROOM_UNAVAILABLE", "This table has closed.");
    if (intent.type === "READY_FOR_NEXT_ROUND") {
      if (this.state.phase !== "ROUND_SCORING") return error("WRONG_PHASE", "The round is not over.");
      this.ready.add(seat);
      this.emit([]);
      this.reschedule();
      return { ok: true };
    }
    // Turn-based actions must be based on the current state (rejects double
    // submits and actions taken on an outdated view). Declarations race the
    // dealing timer by design, so the engine alone validates them.
    const turnBased = intent.type === "PLAY_CARDS" || intent.type === "BURY_CARDS";
    if (turnBased && expectedRevision !== undefined && expectedRevision !== this.state.revision) {
      return error("STALE_REVISION", "The game moved on; please try again.");
    }
    return this.applyAndCommit({ ...intent, seat } as PlayerCommand);
  }

  /** Debug: performs one legal action for `seat` as if it were a bot. */
  autoPlay(seat: Seat): SubmitResult {
    const command = chooseBotCommand(this.getView(seat), this.botRng, { declareChance: 0, throwChance: 0 });
    if (!command) return error("NOTHING_TO_DO", "No action is available for this seat.");
    return this.applyAndCommit(command);
  }

  /**
   * Debug: plays every seat (bots and humans) with single-card leads until
   * each hand holds exactly one card, i.e. the next trick is the final trick.
   */
  fastForwardToFinalTrick(): SubmitResult {
    for (let guard = 0; guard < 10_000; guard++) {
      const s = this.state;
      if (s.phase === "PLAYING" && s.round.currentTrick?.plays.length === 0 && s.round.hands.every((h) => h.length <= 1)) {
        return { ok: true };
      }
      const result = this.advanceAnySeat();
      if (!result.ok) return result;
    }
    return error("NOTHING_TO_DO", "Could not reach the final trick.");
  }

  /** Debug: replaces the state wholesale (crafted scenarios). */
  replaceState(state: GameState): void {
    this.ready.clear();
    this.commit(state, []);
  }

  destroy(): void {
    this.destroyed = true;
    this.clearTimer("system");
    this.clearTimer("bot");
    this.listeners.clear();
  }

  // ---------------------------------------------------------------------

  private advanceAnySeat(): SubmitResult {
    const s = this.state;
    switch (s.phase) {
      case "DEALING_AND_DECLARING":
        return this.applySystem({ type: "DEAL_ALL" });
      case "KITTY_TRUMP_REVEAL":
        return this.applySystem({ type: "ADVANCE_KITTY_REVEAL" });
      case "TRUMP_FINALIZATION":
        if (!s.round.trump) {
          // First-round last call: let someone take the deal rather than redealing forever.
          for (const seat of SEATS) {
            const command = chooseBotCommand(this.getView(seat), this.botRng, { declareChance: 1 });
            if (command?.type === "DECLARE_TRUMP") return this.applyAndCommit(command);
          }
        }
        return this.applySystem({ type: "FINALIZE_TRUMP" });
      case "DEALER_BURY":
      case "PLAYING": {
        const seat = s.round.turn;
        if (seat === null) return error("NOTHING_TO_DO", "Nobody to act.");
        const command = chooseBotCommand(this.getView(seat), this.botRng, { declareChance: 0, throwChance: 0, leadSinglesOnly: true });
        if (!command) return error("NOTHING_TO_DO", "No action available.");
        return this.applyAndCommit(command);
      }
      default:
        return error("WRONG_PHASE", "No round in progress.");
    }
  }

  private applySystem(command: GameCommand): SubmitResult {
    return this.applyAndCommit(command);
  }

  private applyAndCommit(command: GameCommand): SubmitResult {
    const result = applyCommand(this.state, command, { rng: this.rng });
    if (!result.ok) return { ok: false, error: result.error satisfies ErrorInfo };
    this.commit(result.state, result.events);
    return { ok: true };
  }

  private commit(state: GameState, events: GameEvent[]): void {
    const previousPhase = this.state.phase;
    this.state = state;
    if (state.phase === "ROUND_SCORING" && previousPhase !== "ROUND_SCORING") this.ready.clear();
    this.emit(events);
    this.reschedule();
  }

  private emit(events: GameEvent[]): void {
    const taunt = botTaunt(this.state, events, (seat) => this.botSeats.has(seat), this.botRng) ?? undefined;
    const update: TableUpdate = { ...this.snapshot(), events, taunt };
    for (const listener of this.listeners) listener(update);
  }

  private reschedule(): void {
    if (this.started && !this.destroyed) this.schedule();
  }

  private clearTimer(slot: "system" | "bot"): void {
    const timer = slot === "system" ? this.systemTimer : this.botTimer;
    if (timer) this.scheduler.clearTimeout(timer.handle);
    if (slot === "system") this.systemTimer = null;
    else this.botTimer = null;
  }

  /** Keeps a timer for `key`; restarting only when the key changes. */
  private setTimer(slot: "system" | "bot", key: string | null, delay: number, fn: () => void): void {
    const current = slot === "system" ? this.systemTimer : this.botTimer;
    if (current && current.key === key) return;
    this.clearTimer(slot);
    if (key === null) return;
    const handle = this.scheduler.setTimeout(() => {
      if (slot === "system") this.systemTimer = null;
      else this.botTimer = null;
      if (!this.destroyed) fn();
    }, delay);
    const timer = { key, handle };
    if (slot === "system") this.systemTimer = timer;
    else this.botTimer = timer;
  }

  private schedule(): void {
    const s = this.state;
    // Timer keys include the redeal count and declarations so each new deal/window gets a fresh timer.
    const round = `${s.roundNumber}.${s.round.redeals}`;
    const t = this.timing;
    switch (s.phase) {
      case "DEALING_AND_DECLARING":
        this.setTimer("system", `deal:${round}:${s.round.dealtCount}`, t.dealIntervalMs, () => {
          this.botsConsiderDeclaring();
          if (this.state.phase !== "DEALING_AND_DECLARING") return;
          this.applySystem({ type: t.dealIntervalMs === 0 ? "DEAL_ALL" : "DEAL_CARD" });
        });
        break;
      case "KITTY_TRUMP_REVEAL":
        this.setTimer("system", `reveal:${round}:${s.round.kittyRevealedCount}`, t.kittyRevealIntervalMs, () => {
          this.botsConsiderDeclaring();
          if (this.state.phase === "KITTY_TRUMP_REVEAL") this.applySystem({ type: "ADVANCE_KITTY_REVEAL" });
        });
        break;
      case "TRUMP_FINALIZATION":
        this.setTimer("system", `finalize:${round}:${s.round.declarationHistory.length}`, t.finalizationWindowMs, () => {
          // Bots get their say before the window closes, even with a zero-length window
          // (in the first-round last call they always take the deal if they can).
          this.botsConsiderDeclaring();
          if (this.state.phase === "TRUMP_FINALIZATION") this.applySystem({ type: "FINALIZE_TRUMP" });
        });
        break;
      case "ROUND_SCORING": {
        const waiting = SEATS.some((seat) => !this.botSeats.has(seat) && !this.absentSeats.has(seat) && !this.ready.has(seat));
        const allBots = SEATS.every((seat) => this.botSeats.has(seat));
        this.setTimer("system", waiting ? null : `next:${round}`, allBots ? t.roundPauseMs : 0, () => {
          if (this.state.phase === "ROUND_SCORING") this.applySystem({ type: "START_NEXT_ROUND" });
        });
        break;
      }
      default:
        this.clearTimer("system");
    }
    this.scheduleBot();
  }

  private scheduleBot(): void {
    const s = this.state;
    let seat: Seat | null = null;
    let delay = this.timing.botDelayMs;
    if (s.phase === "DEALER_BURY") {
      const rebel = this.botDealDeclare.declareChance === 0 ? undefined : SEATS.find((x) => this.botSeats.has(x) && botWantsRevolt(this.getView(x)));
      seat = rebel ?? s.round.turn;
      if (rebel === undefined) delay = Math.max(delay, this.timing.revoltWindowMs);
    } else if (s.phase === "PLAYING") {
      seat = s.round.turn;
    } else if (s.phase === "TRUMP_FINALIZATION") {
      // Human-first tables (tutorial) leave the whole first-round last call to the human; bots take the deal when it closes.
      const humanFirst = s.round.trump === null && this.botDealDeclare.declareChance === 0;
      seat = humanFirst ? null : (SEATS.find((x) => this.botSeats.has(x) && !s.round.finalizationPasses.includes(x)) ?? null);
    }
    if (seat === null || !this.botSeats.has(seat)) {
      this.clearTimer("bot");
      return;
    }
    const newTrick = s.phase === "PLAYING" && s.round.currentTrick?.plays.length === 0 && s.round.completedTricks.length > 0;
    if (newTrick) delay += this.timing.trickPauseMs;
    const actor = seat;
    this.setTimer("bot", `bot:${s.revision}:${actor}`, delay, () => {
      const command = chooseBotCommand(this.getView(actor), this.botRng, { declareChance: 0.25 });
      if (command) this.applyAndCommit(command);
    });
  }

  private botsConsiderDeclaring(): void {
    for (const seat of SEATS) {
      if (!this.botSeats.has(seat)) continue;
      const command = chooseBotCommand(this.getView(seat), this.botRng, this.botDealDeclare);
      if (command?.type === "DECLARE_TRUMP") this.applyAndCommit(command);
    }
  }
}
