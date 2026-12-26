/**
 * Rooms, seats, hosts and reconnect tokens. Transport-agnostic: the socket
 * layer calls these methods with a connection id and forwards the callbacks.
 *
 * - A room code is only for finding a room; the private token is the only
 *   reconnect credential.
 * - Seats (and therefore teams and hands) are preserved across disconnects.
 * - The host chooses 1-deck/2-deck before the match; the mode is locked once
 *   the match starts. If the host disconnects, host passes to another
 *   connected player.
 */
import { SEAT_NAMES, SEATS, type DeckMode, type Rng, type Seat } from "@shengji/game-engine";
import {
  GameTable,
  GongzhuTable,
  generateRoomCode,
  normalizeDisplayName,
  normalizeRoomCode,
  parseReactionEmoji,
  parseTableIntent,
  TUTORIAL_BOT_SEATS,
  TUTORIAL_SEAT,
  TUTORIAL_TIMING,
  tutorialDeck,
  type EmojiReaction,
  type ErrorInfo,
  type GameKind,
  type GongzhuTableUpdate,
  type JoinResponse,
  type LobbyState,
  parseAvatar,
  type Avatar,
  type Scheduler,
  type SeatInfo,
  type SubmitResult,
  type TableMeta,
  type TableTiming,
  type TableUpdate,
} from "@shengji/shared";

export interface RoomPlayer {
  seat: Seat;
  name: string;
  token: string | null;
  connectionId: string | null;
  isBot: boolean;
  lastSeen: number;
  avatar?: Avatar | null;
}

export interface Room {
  code: string;
  game: GameKind;
  deckMode: DeckMode;
  allowHistory: boolean;
  players: (RoomPlayer | null)[];
  hostSeat: Seat | null;
  table: GameTable | GongzhuTable | null;
  createdAt: number;
  lastActivity: number;
  unsubscribe: (() => void) | null;
  /** Private practice table (one human, three bots); nobody can join. */
  tutorial: boolean;
}

export interface RoomManagerDeps {
  rng: Rng;
  tokenFactory: () => string;
  now?: () => number;
  scheduler?: Scheduler;
  timing?: Partial<TableTiming>;
  /** Development-only conveniences (bots, auto-play). Never enable in production. */
  debug?: boolean;
  /** Rooms with no connected human for this long are deleted. */
  idleTimeoutMs?: number;
  /** Before the match, a disconnected player's seat is freed after this long. */
  lobbyGraceMs?: number;
  onLobbyChange: (room: Room) => void;
  onGameUpdate: (room: Room, update: TableUpdate | GongzhuTableUpdate) => void;
  onReaction?: (room: Room, reaction: EmojiReaction) => void;
  /** A newer connection reclaimed this connection's seat with the same token. */
  onReplaced?: (connectionId: string) => void;
}

interface Binding {
  code: string;
  seat: Seat;
}

function fail(code: string, message: string): { ok: false; error: ErrorInfo } {
  return { ok: false, error: { code, message } };
}

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly connections = new Map<string, Binding>();
  private readonly tokens = new Map<string, Binding>();
  private readonly now: () => number;
  private readonly idleTimeoutMs: number;
  private readonly lobbyGraceMs: number;
  private reactionSeq = 0;

  constructor(private readonly deps: RoomManagerDeps) {
    this.now = deps.now ?? Date.now;
    this.idleTimeoutMs = deps.idleTimeoutMs ?? 30 * 60 * 1000;
    this.lobbyGraceMs = deps.lobbyGraceMs ?? 60 * 1000;
  }

  get debug(): boolean {
    return this.deps.debug === true;
  }

  getRoom(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  bindingFor(connectionId: string): Binding | undefined {
    return this.connections.get(connectionId);
  }

  createRoom(rawName: unknown, connectionId: string, rawAvatar?: unknown): JoinResponse {
    const name = normalizeDisplayName(rawName);
    if (!name) return fail("INVALID_NAME", "Enter a display name (1–20 characters).");
    this.detach(connectionId);
    let code = generateRoomCode(this.deps.rng);
    while (this.rooms.has(code)) code = generateRoomCode(this.deps.rng);
    const room: Room = {
      code,
      game: "sheng-ji",
      deckMode: "two-deck",
      allowHistory: true,
      players: [null, null, null, null],
      hostSeat: 0,
      table: null,
      createdAt: this.now(),
      lastActivity: this.now(),
      unsubscribe: null,
      tutorial: false,
    };
    this.rooms.set(code, room);
    return this.seatPlayer(room, 0, name, connectionId, parseAvatar(rawAvatar));
  }

  /** A private one-deck game against three bots that starts immediately. */
  createTutorial(rawName: unknown, connectionId: string, rawAvatar?: unknown): JoinResponse {
    const name = normalizeDisplayName(rawName) ?? "Player";
    this.detach(connectionId);
    let code = generateRoomCode(this.deps.rng);
    while (this.rooms.has(code)) code = generateRoomCode(this.deps.rng);
    const room: Room = {
      code,
      game: "sheng-ji",
      deckMode: "one-deck",
      allowHistory: true,
      players: [null, null, null, null],
      hostSeat: TUTORIAL_SEAT,
      table: null,
      createdAt: this.now(),
      lastActivity: this.now(),
      unsubscribe: null,
      tutorial: true,
    };
    this.rooms.set(code, room);
    for (const seat of TUTORIAL_BOT_SEATS) {
      room.players[seat] = this.bot(seat);
    }
    const joined = this.seatPlayer(room, TUTORIAL_SEAT, name, connectionId, parseAvatar(rawAvatar));
    this.launch(room);
    return joined;
  }

  joinRoom(rawName: unknown, rawCode: unknown, connectionId: string, rawAvatar?: unknown): JoinResponse {
    const name = normalizeDisplayName(rawName);
    if (!name) return fail("INVALID_NAME", "Enter a display name (1–20 characters).");
    const code = typeof rawCode === "string" ? normalizeRoomCode(rawCode) : null;
    if (!code) return fail("INVALID_CODE", "Room codes are 6 characters.");
    const room = this.rooms.get(code);
    if (!room) return fail("ROOM_NOT_FOUND", "No room with that code.");
    if (room.tutorial) return fail("ROOM_UNAVAILABLE", "That game has already started.");
    // Rejoin by name: a disconnected human's seat goes to whoever joins with the same name (case-insensitive).
    // shortcut: the name is the only check, so anyone who knows the code and the name can take an offline seat.
    const returning = room.players.find((p) => p && !p.isBot && !p.connectionId && p.name.toLowerCase() === name.toLowerCase());
    if (returning) {
      this.detach(connectionId);
      if (returning.token) this.tokens.delete(returning.token);
      return this.seatPlayer(room, returning.seat, returning.name, connectionId, parseAvatar(rawAvatar) ?? returning.avatar ?? null);
    }
    if (room.table) return fail("ROOM_UNAVAILABLE", "That game has already started. To rejoin, use the name you played under.");
    const seat = SEATS.find((s) => room.players[s] === null);
    if (seat === undefined) return fail("ROOM_FULL", "That room is full.");
    this.detach(connectionId);
    return this.seatPlayer(room, seat, name, connectionId, parseAvatar(rawAvatar));
  }

  /** Before the match, a player may move to any open seat (choosing their team). */
  moveSeat(connectionId: string, rawSeat: unknown): SubmitResult {
    const found = this.lookup(connectionId);
    if (!found) return fail("NOT_SEATED", "You are not in a room.");
    const { room, player } = found;
    if (room.table) return fail("GAME_ALREADY_STARTED", "Seats are locked once the match begins.");
    const seat = SEATS.find((s) => s === rawSeat);
    if (seat === undefined) return fail("INVALID_REQUEST", "Unknown seat.");
    if (room.players[seat] !== null) return fail("SEAT_TAKEN", "That seat is taken.");
    room.players[player.seat] = null;
    if (room.hostSeat === player.seat) room.hostSeat = seat;
    player.seat = seat;
    room.players[seat] = player;
    const binding = { code: room.code, seat };
    if (player.token) this.tokens.set(player.token, binding);
    this.connections.set(connectionId, binding);
    this.touch(room);
    this.deps.onLobbyChange(room);
    return { ok: true };
  }

  /** Host only, before the match: puts a bot in an open seat, or removes one. */
  setSeatBot(connectionId: string, rawSeat: unknown, rawBot: unknown): SubmitResult {
    const found = this.lookup(connectionId);
    if (!found) return fail("NOT_SEATED", "You are not in a room.");
    const { room, player } = found;
    if (room.hostSeat !== player.seat) return fail("NOT_HOST", "Only the host can add or remove bots.");
    if (room.table) return fail("GAME_ALREADY_STARTED", "Seats are locked once the match begins.");
    const seat = SEATS.find((s) => s === rawSeat);
    if (seat === undefined || typeof rawBot !== "boolean") return fail("INVALID_REQUEST", "Invalid bot setting.");
    const current = room.players[seat];
    if (current && !current.isBot) return fail("SEAT_TAKEN", "A player is sitting there.");
    room.players[seat] = rawBot ? this.bot(seat) : null;
    this.touch(room);
    this.deps.onLobbyChange(room);
    return { ok: true };
  }

  reconnect(rawToken: unknown, connectionId: string): JoinResponse {
    const binding = typeof rawToken === "string" ? this.tokens.get(rawToken) : undefined;
    const room = binding ? this.rooms.get(binding.code) : undefined;
    const player = binding && room ? room.players[binding.seat] : null;
    if (!binding || !room || !player || player.token !== rawToken) return fail("INVALID_TOKEN", "That session has expired.");
    if (player.connectionId && player.connectionId !== connectionId) {
      this.connections.delete(player.connectionId);
      this.deps.onReplaced?.(player.connectionId);
    }
    // Idempotent for the same connection; otherwise vacate any other seat this connection holds.
    const current = this.connections.get(connectionId);
    if (current && (current.code !== binding.code || current.seat !== binding.seat)) this.detach(connectionId);
    player.connectionId = connectionId;
    player.lastSeen = this.now();
    this.connections.set(connectionId, binding);
    room.lastActivity = this.now();
    room.table?.setPresent(player.seat, true);
    this.syncStandIns(room);
    if (room.hostSeat === null || !this.isConnected(room, room.hostSeat)) room.hostSeat = player.seat;
    this.deps.onLobbyChange(room);
    if (room.table) this.deps.onGameUpdate(room, room.table.snapshot());
    return { ok: true, code: room.code, seat: player.seat, token: rawToken as string };
  }

  /** Explicit leave. Before the match the seat is freed; during it the seat is kept for reconnection. */
  leave(connectionId: string): SubmitResult {
    const found = this.lookup(connectionId);
    if (!found) return fail("NOT_SEATED", "You are not in a room.");
    const { room, player } = found;
    if (room.tutorial) {
      this.deleteRoom(room);
      return { ok: true };
    }
    if (room.table) {
      this.disconnect(connectionId);
      return { ok: true };
    }
    this.connections.delete(connectionId);
    if (player.token) this.tokens.delete(player.token);
    room.players[player.seat] = null;
    this.afterDeparture(room);
    return { ok: true };
  }

  disconnect(connectionId: string): void {
    const found = this.lookup(connectionId);
    this.connections.delete(connectionId);
    if (!found) return;
    const { room, player } = found;
    if (player.connectionId !== connectionId) return;
    player.connectionId = null;
    player.lastSeen = this.now();
    // In the lobby the seat stays reclaimable for a grace period (page reloads); the sweep frees it later.
    room.table?.setPresent(player.seat, false);
    this.syncStandIns(room);
    this.afterDeparture(room);
  }

  setGame(connectionId: string, game: unknown): SubmitResult {
    const found = this.lookup(connectionId);
    if (!found) return fail("NOT_SEATED", "You are not in a room.");
    const { room, player } = found;
    if (room.hostSeat !== player.seat) return fail("NOT_HOST", "Only the host can change the game.");
    if (room.table) return fail("GAME_ALREADY_STARTED", "The game is locked once it begins.");
    if (game !== "sheng-ji" && game !== "gong-zhu") return fail("INVALID_REQUEST", "Unknown game.");
    room.game = game;
    this.touch(room);
    this.deps.onLobbyChange(room);
    return { ok: true };
  }

  setMode(connectionId: string, mode: unknown): SubmitResult {
    const found = this.lookup(connectionId);
    if (!found) return fail("NOT_SEATED", "You are not in a room.");
    const { room, player } = found;
    if (room.hostSeat !== player.seat) return fail("NOT_HOST", "Only the host can change the mode.");
    if (room.table) return fail("GAME_ALREADY_STARTED", "The mode is locked once the match begins.");
    if (mode !== "one-deck" && mode !== "two-deck") return fail("INVALID_REQUEST", "Unknown mode.");
    room.deckMode = mode;
    this.touch(room);
    this.deps.onLobbyChange(room);
    return { ok: true };
  }

  setHistory(connectionId: string, rawAllow: unknown): SubmitResult {
    const found = this.lookup(connectionId);
    if (!found) return fail("NOT_SEATED", "You are not in a room.");
    const { room, player } = found;
    if (room.hostSeat !== player.seat) return fail("NOT_HOST", "Only the host can toggle move history.");
    if (typeof rawAllow !== "boolean") return fail("INVALID_REQUEST", "Invalid history setting.");
    room.allowHistory = rawAllow;
    this.touch(room);
    this.deps.onLobbyChange(room);
    if (room.table) this.deps.onGameUpdate(room, room.table.snapshot());
    return { ok: true };
  }

  start(connectionId: string): SubmitResult {
    const found = this.lookup(connectionId);
    if (!found) return fail("NOT_SEATED", "You are not in a room.");
    const { room, player } = found;
    if (room.hostSeat !== player.seat) return fail("NOT_HOST", "Only the host can start the match.");
    if (room.table) return fail("GAME_ALREADY_STARTED", "The match has already started.");
    if (room.players.some((p) => p === null)) return fail("NEED_FOUR_PLAYERS", "Exactly four players are needed.");
    this.launch(room);
    return { ok: true };
  }

  /** Creates and starts the room's table. */
  private launch(room: Room): void {
    const common = {
      rng: this.deps.rng,
      botSeats: SEATS.filter((s) => room.players[s]?.isBot),
      scheduler: this.deps.scheduler,
      timing: this.deps.timing,
    };
    const table =
      room.game === "gong-zhu"
        ? new GongzhuTable(common)
        : new GameTable({
            ...common,
            deckMode: room.deckMode,
            ...(room.tutorial
              ? {
                  // The player is dealt an early 2 and the bots leave the race for the deal to them.
                  initialDeck: tutorialDeck(this.deps.rng),
                  timing: { ...TUTORIAL_TIMING, ...this.deps.timing },
                  botDeclareChanceDuringDeal: 0,
                }
              : {}),
          });
    room.table = table;
    for (const seat of SEATS) {
      const p = room.players[seat];
      if (p && !p.isBot && !p.connectionId) table.setPresent(seat, false);
    }
    this.syncStandIns(room);
    room.unsubscribe = table.subscribe((update: TableUpdate | GongzhuTableUpdate) => {
      room.lastActivity = this.now();
      this.deps.onGameUpdate(room, update);
      if (update.taunt) this.deps.onReaction?.(room, { id: ++this.reactionSeq, ...update.taunt });
    });
    this.deps.onLobbyChange(room);
    this.deps.onGameUpdate(room, table.snapshot());
    table.start();
  }

  newMatch(connectionId: string): SubmitResult {
    const found = this.lookup(connectionId);
    if (!found) return fail("NOT_SEATED", "You are not in a room.");
    const { room, player } = found;
    if (room.hostSeat !== player.seat) return fail("NOT_HOST", "Only the host can start a new match.");
    if (!room.table?.canEnd()) return fail("INVALID_REQUEST", "The game cannot end right now.");
    room.unsubscribe?.();
    room.unsubscribe = null;
    room.table.destroy();
    room.table = null;
    for (const p of room.players) if (p && !p.isBot && !p.connectionId) p.lastSeen = this.now();
    this.touch(room);
    if (room.tutorial) this.launch(room); // practice tables go straight into another game
    else this.deps.onLobbyChange(room);
    return { ok: true };
  }

  /** Untrusted input: the intent is validated here and the seat comes from the connection. */
  submit(connectionId: string, rawIntent: unknown, rawRevision: unknown): SubmitResult {
    const found = this.lookup(connectionId);
    if (!found) return fail("NOT_SEATED", "You are not in a room.");
    const { room, player } = found;
    if (!room.table) return fail("GAME_NOT_STARTED", "The match has not started.");
    const intent = parseTableIntent(rawIntent);
    if (!intent) return fail("INVALID_REQUEST", "Malformed action.");
    const revision = typeof rawRevision === "number" && Number.isInteger(rawRevision) ? rawRevision : undefined;
    player.lastSeen = this.now();
    this.touch(room);
    return room.table.submit(player.seat, intent, revision);
  }

  /** Broadcasts a quick table emoji reaction from a seated player. */
  react(connectionId: string, rawEmoji: unknown): SubmitResult {
    const found = this.lookup(connectionId);
    if (!found) return fail("NOT_SEATED", "You are not in a room.");
    const { room, player } = found;
    if (!room.table) return fail("GAME_NOT_STARTED", "The match has not started.");
    const emoji = parseReactionEmoji(rawEmoji);
    if (!emoji) return fail("INVALID_REQUEST", "Unknown reaction.");
    player.lastSeen = this.now();
    this.touch(room);
    this.deps.onReaction?.(room, { id: ++this.reactionSeq, seat: player.seat, emoji });
    return { ok: true };
  }

  lobbyFor(room: Room, you: Seat): LobbyState {
    return {
      code: room.code,
      game: room.game,
      deckMode: room.deckMode,
      seats: this.seatInfos(room),
      started: room.table !== null,
      allowHistory: room.allowHistory,
      you,
      debug: this.debug,
      tutorial: room.tutorial,
    };
  }

  metaFor(room: Room): TableMeta {
    return {
      seats: this.seatInfos(room),
      readyForNextRound: room.table?.getReadySeats() ?? [],
      allowHistory: room.allowHistory,
    };
  }

  /** Connected human players with their connection ids. */
  audience(room: Room): { seat: Seat; connectionId: string }[] {
    return room.players.flatMap((p) => (p && p.connectionId && !p.isBot ? [{ seat: p.seat, connectionId: p.connectionId }] : []));
  }

  /**
   * Frees lobby seats whose players have been gone past the grace period and
   * deletes rooms that have had no connected human for the idle timeout.
   */
  sweep(): string[] {
    const removed: string[] = [];
    const now = this.now();
    for (const room of [...this.rooms.values()]) {
      if (!room.table) {
        let freed = false;
        for (const p of room.players) {
          if (p && !p.isBot && !p.connectionId && now - p.lastSeen >= this.lobbyGraceMs) {
            if (p.token) this.tokens.delete(p.token);
            room.players[p.seat] = null;
            freed = true;
          }
        }
        if (freed) {
          this.afterDeparture(room);
          if (!this.rooms.has(room.code)) {
            removed.push(room.code);
            continue;
          }
        }
      }
      const connected = room.players.some((p) => p && !p.isBot && p.connectionId);
      if (!connected && now - room.lastActivity >= this.idleTimeoutMs) {
        this.deleteRoom(room);
        removed.push(room.code);
      }
    }
    return removed;
  }

  /** Stops every table (server shutdown). */
  closeAll(): void {
    for (const room of [...this.rooms.values()]) this.deleteRoom(room);
  }

  // ---- development-only -------------------------------------------------

  addBots(connectionId: string): SubmitResult {
    if (!this.debug) return fail("INVALID_REQUEST", "Debug tools are disabled.");
    const found = this.lookup(connectionId);
    if (!found) return fail("NOT_SEATED", "You are not in a room.");
    const { room } = found;
    if (room.table) return fail("GAME_ALREADY_STARTED", "The match has already started.");
    for (const seat of SEATS) {
      if (room.players[seat] === null) {
        room.players[seat] = this.bot(seat);
      }
    }
    this.deps.onLobbyChange(room);
    return { ok: true };
  }

  autoPlay(connectionId: string): SubmitResult {
    if (!this.debug) return fail("INVALID_REQUEST", "Debug tools are disabled.");
    const found = this.lookup(connectionId);
    if (!found?.room.table) return fail("GAME_NOT_STARTED", "The match has not started.");
    return found.room.table.autoPlay(found.player.seat);
  }

  fastForward(connectionId: string): SubmitResult {
    if (!this.debug) return fail("INVALID_REQUEST", "Debug tools are disabled.");
    const found = this.lookup(connectionId);
    if (!found?.room.table) return fail("GAME_NOT_STARTED", "The match has not started.");
    return found.room.table.fastForwardToFinalTrick();
  }

  // ---------------------------------------------------------------------

  private seatPlayer(room: Room, seat: Seat, name: string, connectionId: string, avatar: Avatar | null): JoinResponse {
    const token = this.deps.tokenFactory();
    room.players[seat] = { seat, name, token, connectionId, isBot: false, lastSeen: this.now(), avatar };
    if (room.hostSeat === null || !this.isConnected(room, room.hostSeat)) room.hostSeat = seat;
    const binding = { code: room.code, seat };
    this.tokens.set(token, binding);
    this.connections.set(connectionId, binding);
    room.table?.setPresent(seat, true);
    this.syncStandIns(room);
    this.touch(room);
    this.deps.onLobbyChange(room);
    if (room.table) this.deps.onGameUpdate(room, room.table.snapshot());
    return { ok: true, code: room.code, seat, token };
  }

  private lookup(connectionId: string): { room: Room; player: RoomPlayer } | null {
    const binding = this.connections.get(connectionId);
    if (!binding) return null;
    const room = this.rooms.get(binding.code);
    const player = room?.players[binding.seat];
    if (!room || !player || player.connectionId !== connectionId) return null;
    return { room, player };
  }

  /** A connection can only occupy one seat: leaving any previous seat first. */
  private detach(connectionId: string): void {
    if (this.connections.has(connectionId)) this.leave(connectionId);
  }

  private isConnected(room: Room, seat: Seat): boolean {
    const p = room.players[seat];
    return !!p && !p.isBot && p.connectionId !== null;
  }

  private afterDeparture(room: Room): void {
    const humans = room.players.filter((p): p is RoomPlayer => !!p && !p.isBot);
    if (!room.table && humans.length === 0) {
      this.deleteRoom(room);
      return;
    }
    if (room.hostSeat === null || !this.isConnected(room, room.hostSeat)) {
      const next = SEATS.find((s) => this.isConnected(room, s));
      if (next !== undefined) room.hostSeat = next;
      else if (!room.table) room.hostSeat = humans[0]?.seat ?? null;
    }
    this.touch(room);
    this.deps.onLobbyChange(room);
    if (room.table) this.deps.onGameUpdate(room, room.table.snapshot());
  }

  private bot(seat: Seat): RoomPlayer {
    return { seat, name: `${SEAT_NAMES[seat]} (bot)`, token: null, connectionId: null, isBot: true, lastSeen: this.now() };
  }

  /**
   * During a match a bot plays for each disconnected human until they return.
   * With no human connected at all, nobody stands in and the table waits.
   */
  private syncStandIns(room: Room): void {
    if (!room.table) return;
    const anyoneHere = room.players.some((p) => p && !p.isBot && p.connectionId);
    for (const p of room.players) {
      if (p && !p.isBot) room.table.setBot(p.seat, anyoneHere && !p.connectionId);
    }
  }

  private seatInfos(room: Room): SeatInfo[] {
    return SEATS.map((seat) => {
      const p = room.players[seat];
      return {
        seat,
        name: p?.name ?? null,
        // A disconnected human's seat reads as a bot while one plays for them.
        isBot: p ? p.isBot || (room.table?.isBot(seat) ?? false) : false,
        connected: p ? p.isBot || p.connectionId !== null : false,
        isHost: room.hostSeat === seat,
        avatar: p?.avatar ?? null,
      };
    });
  }

  private touch(room: Room): void {
    room.lastActivity = this.now();
  }

  private deleteRoom(room: Room): void {
    room.unsubscribe?.();
    room.table?.destroy();
    for (const p of room.players) {
      if (p?.token) this.tokens.delete(p.token);
      if (p?.connectionId) this.connections.delete(p.connectionId);
    }
    this.rooms.delete(room.code);
  }
}
