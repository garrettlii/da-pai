/**
 * Development-only client: runs the authoritative GameTable inside the
 * browser with bots, so the full game is playable without a server. Never
 * offered in production builds.
 */
import { createSeededRng, SEAT_NAMES, SEATS, type Card, type DeckMode, type GameState, type Seat } from "@shengji/game-engine";
import { GameTable, type SubmitResult, type TableIntent, type TableMeta, type TableTiming } from "@shengji/shared";
import type { ClientSnapshot, GameClient } from "./types";

export interface LocalGameOptions {
  deckMode: DeckMode;
  seed: string;
  botSeats: Seat[];
  controlledSeat: Seat;
  timing: TableTiming;
  initialState?: GameState;
  initialDeck?: Card[];
  firstDealer?: Seat | "steal";
}

export class LocalGameClient implements GameClient {
  readonly kind = "local" as const;
  readonly table: GameTable;
  private controlledSeat: Seat;
  private snapshot: ClientSnapshot | null = null;
  private sequence = 0;
  private readonly listeners = new Set<() => void>();
  private readonly botSeats: Set<Seat>;

  constructor(readonly options: LocalGameOptions) {
    this.controlledSeat = options.controlledSeat;
    this.botSeats = new Set(options.botSeats);
    this.table = new GameTable({
      deckMode: options.deckMode,
      rng: createSeededRng(options.seed),
      botRng: createSeededRng(`${options.seed}:bots`),
      botSeats: options.botSeats,
      timing: options.timing,
      initialState: options.initialState,
      initialDeck: options.initialDeck,
      firstDealer: options.firstDealer,
    });
    this.table.subscribe(({ events }) => this.refresh(events));
    this.refresh([]);
    this.table.start();
  }

  get seat(): Seat {
    return this.controlledSeat;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): ClientSnapshot | null {
    return this.snapshot;
  }

  async send(intent: TableIntent): Promise<SubmitResult> {
    const revision = this.snapshot?.view.revision;
    return this.table.submit(this.controlledSeat, intent, revision);
  }

  dispose(): void {
    this.table.destroy();
    this.listeners.clear();
  }

  // ---- dev controls -----------------------------------------------------

  setControlledSeat(seat: Seat): void {
    this.controlledSeat = seat;
    this.refresh([]);
  }

  setBot(seat: Seat, isBot: boolean): void {
    if (isBot) this.botSeats.add(seat);
    else this.botSeats.delete(seat);
    this.table.setBot(seat, isBot);
    this.refresh([]);
  }

  autoPlay(): SubmitResult {
    return this.table.autoPlay(this.controlledSeat);
  }

  fastForwardToFinalTrick(): SubmitResult {
    return this.table.fastForwardToFinalTrick();
  }

  private meta(): TableMeta {
    return {
      seats: SEATS.map((seat) => ({
        seat,
        name: this.botSeats.has(seat) ? `Bot ${SEAT_NAMES[seat]}` : seat === this.controlledSeat ? "You" : `Player ${SEAT_NAMES[seat]}`,
        isBot: this.botSeats.has(seat),
        connected: true,
        isHost: seat === this.controlledSeat,
      })),
      readyForNextRound: this.table.getReadySeats(),
    };
  }

  private refresh(events: ClientSnapshot["events"]): void {
    this.snapshot = {
      view: this.table.getView(this.controlledSeat),
      meta: this.meta(),
      events,
      sequence: ++this.sequence,
    };
    for (const listener of this.listeners) listener();
  }
}
