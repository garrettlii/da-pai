/**
 * GongzhuTable: runs one live Gong Zhu game. Same surface as GameTable so rooms
 * can hold either; far fewer timers, since only bots and the next deal wait.
 */
import { SEATS, type Rng, type Seat } from "@shengji/game-engine";
import {
  applyGongzhuCommand,
  chooseGongzhuCard,
  createGongzhuGame,
  getGongzhuView,
  isPig,
  type GongzhuCommand,
  type GongzhuEvent,
  type GongzhuState,
  type GongzhuView,
} from "@shengji/game-engine/gongzhu";
import type { SubmitResult, TableIntent } from "./protocol.js";
import { realScheduler, type Scheduler } from "./scheduler.js";
import { DEFAULT_TIMING, type BotTaunt, type TableTiming } from "./table.js";

export interface GongzhuTableUpdate {
  game: "gong-zhu";
  state: GongzhuState;
  events: GongzhuEvent[];
  taunt?: BotTaunt;
}

export interface GongzhuTableOptions {
  rng: Rng;
  botSeats?: readonly Seat[];
  timing?: Partial<TableTiming>;
  scheduler?: Scheduler;
  initialState?: GongzhuState;
}

/** Chance (percent) a bot reacts when the pig lands. */
export const PIG_TAUNT_CHANCE = 60;

/** When the pig lands, a bot that threw it gloats, or a bot that caught it sulks. */
export function pigTaunt(events: readonly GongzhuEvent[], isBot: (seat: Seat) => boolean, rng: Rng): BotTaunt | null {
  const done = events.find((e) => e.type === "TRICK_COMPLETED");
  const pig = done?.type === "TRICK_COMPLETED" ? done.trick.plays.find((p) => isPig(p.card)) : undefined;
  if (done?.type !== "TRICK_COMPLETED" || !pig || rng.nextInt(100) >= PIG_TAUNT_CHANCE) return null;
  const { winner } = done.trick;
  if (pig.seat !== winner && isBot(pig.seat)) return { seat: pig.seat, emoji: "laugh" };
  return isBot(winner) ? { seat: winner, emoji: rng.nextInt(2) === 0 ? "angry" : "sad" } : null;
}

export class GongzhuTable {
  readonly game = "gong-zhu";
  private state: GongzhuState;
  private readonly rng: Rng;
  private readonly timing: TableTiming;
  private readonly scheduler: Scheduler;
  private readonly botSeats: Set<Seat>;
  private readonly absentSeats = new Set<Seat>();
  private readonly ready = new Set<Seat>();
  private readonly listeners = new Set<(update: GongzhuTableUpdate) => void>();
  private timer: { key: string; handle: unknown } | null = null;
  private started = false;
  private destroyed = false;

  constructor(options: GongzhuTableOptions) {
    this.rng = options.rng;
    this.timing = { ...DEFAULT_TIMING, ...options.timing };
    this.scheduler = options.scheduler ?? realScheduler;
    this.botSeats = new Set(options.botSeats);
    this.state = options.initialState ?? createGongzhuGame({ rng: options.rng });
  }

  start(): void {
    this.started = true;
    this.schedule();
  }

  subscribe(listener: (update: GongzhuTableUpdate) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Authoritative state — server-side only, never send to clients. */
  getState(): GongzhuState {
    return this.state;
  }

  getView(seat: Seat): GongzhuView {
    return getGongzhuView(this.state, seat);
  }

  /** The current state as an update without news (reconnects, seat changes). */
  snapshot(): GongzhuTableUpdate {
    return { game: this.game, state: this.state, events: [] };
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
    this.schedule();
  }

  setPresent(seat: Seat, present: boolean): void {
    if (present) this.absentSeats.delete(seat);
    else this.absentSeats.add(seat);
    this.schedule();
  }

  /** The host may close the game between rounds. */
  canEnd(): boolean {
    return this.state.phase === "ROUND_OVER";
  }

  submit(seat: Seat, intent: TableIntent, expectedRevision?: number): SubmitResult {
    if (this.destroyed) return fail("ROOM_UNAVAILABLE", "This table has closed.");
    if (intent.type === "READY_FOR_NEXT_ROUND") {
      if (this.state.phase !== "ROUND_OVER") return fail("WRONG_PHASE", "The round is not over.");
      this.ready.add(seat);
      this.emit([]);
      this.schedule();
      return { ok: true };
    }
    if (intent.type !== "PLAY_CARDS") return fail("INVALID_REQUEST", "That is not a Gong Zhu move.");
    if (intent.cardIds.length !== 1) return fail("WRONG_CARD_COUNT", "Play exactly one card.");
    if (expectedRevision !== undefined && expectedRevision !== this.state.revision) return fail("STALE_REVISION", "The game moved on; please try again.");
    return this.apply({ type: "PLAY_CARD", seat, cardId: intent.cardIds[0]! });
  }

  /** Debug: plays one card for `seat` as a bot would. */
  autoPlay(seat: Seat): SubmitResult {
    if (this.state.turn !== seat) return fail("NOTHING_TO_DO", "No action is available for this seat.");
    return this.playBot(seat);
  }

  /** Debug: plays every seat until one trick is left. */
  fastForwardToFinalTrick(): SubmitResult {
    if (this.state.turn === null) return fail("WRONG_PHASE", "No round in progress.");
    while (this.state.completedTricks.length < 12) this.playBot(this.state.turn!);
    return { ok: true };
  }

  destroy(): void {
    this.destroyed = true;
    this.setTimer(null);
    this.listeners.clear();
  }

  private playBot(seat: Seat): SubmitResult {
    return this.apply({ type: "PLAY_CARD", seat, cardId: chooseGongzhuCard(this.getView(seat)).id });
  }

  private apply(command: GongzhuCommand): SubmitResult {
    const result = applyGongzhuCommand(this.state, command, { rng: this.rng });
    if (!result.ok) return result;
    this.state = result.state;
    if (command.type === "START_NEXT_ROUND") this.ready.clear();
    this.emit(result.events);
    this.schedule();
    return { ok: true };
  }

  private emit(events: GongzhuEvent[]): void {
    const taunt = pigTaunt(events, (seat) => this.botSeats.has(seat), this.rng) ?? undefined;
    const update: GongzhuTableUpdate = { ...this.snapshot(), events, taunt };
    for (const listener of this.listeners) listener(update);
  }

  /** One thing is ever pending: a bot's card or the next deal. An unchanged key keeps its running timer. */
  private setTimer(next: { key: string; delay: number; fn: () => void } | null): void {
    if (this.timer && this.timer.key === next?.key) return;
    if (this.timer) this.scheduler.clearTimeout(this.timer.handle);
    this.timer = next && {
      key: next.key,
      handle: this.scheduler.setTimeout(() => {
        this.timer = null;
        next.fn();
      }, next.delay),
    };
  }

  private schedule(): void {
    if (!this.started || this.destroyed) return;
    const { state: s, timing: t } = this;
    if (s.phase === "ROUND_OVER") {
      const waiting = SEATS.some((seat) => !this.botSeats.has(seat) && !this.absentSeats.has(seat) && !this.ready.has(seat));
      const allBots = SEATS.every((seat) => this.botSeats.has(seat));
      this.setTimer(waiting ? null : { key: `next:${s.roundNumber}`, delay: allBots ? t.roundPauseMs : 0, fn: () => void this.apply({ type: "START_NEXT_ROUND" }) });
      return;
    }
    const seat = s.turn!;
    if (!this.botSeats.has(seat)) return this.setTimer(null);
    // Let players watch the deal, or the trick being collected, before a bot leads.
    const pause = s.currentTrick.length > 0 ? 0 : s.completedTricks.length > 0 ? t.trickPauseMs : t.dealIntervalMs * 13;
    this.setTimer({ key: `bot:${s.revision}:${seat}`, delay: t.botDelayMs + pause, fn: () => void this.playBot(seat) });
  }
}

function fail(code: string, message: string): SubmitResult {
  return { ok: false, error: { code, message } };
}
