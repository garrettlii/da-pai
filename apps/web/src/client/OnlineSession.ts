/**
 * One Socket.IO connection to the authoritative server for the whole online
 * flow: create/join a room, lobby, then the game. The server only ever sends
 * this player's own projection.
 *
 * Reconnection: the server issues a private token, kept in localStorage (so
 * it survives closing the tab) and mirrored in sessionStorage (so several tabs
 * of one browser each reclaim their own seat after a reload). The room code
 * alone can never reclaim a seat.
 */
import { io, type Socket } from "socket.io-client";
import type { DeckMode, Seat } from "@shengji/game-engine";
import type {
  Avatar,
  ClientToServerEvents,
  EmojiReaction,
  GameKind,
  GameUpdate,
  GongzhuUpdate,
  JoinResponse,
  LobbyState,
  ReactionEmoji,
  ServerToClientEvents,
  SubmitResult,
  TableIntent,
} from "@shengji/shared";
import type { ClientSnapshot, GameClient } from "./types";

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export interface StoredSession {
  token: string;
  code: string;
}

export interface SessionState {
  connection: ConnectionStatus;
  /** True while a stored token is being exchanged for the seat. */
  resuming: boolean;
  lobby: LobbyState | null;
  /** Sheng Ji table. At most one of `snapshot` and `gongzhu` is set. */
  snapshot: ClientSnapshot | null;
  /** Gong Zhu table. */
  gongzhu: GongzhuUpdate | null;
  /** Set when a stored session could not be resumed (expired room, etc.). */
  notice: string | null;
}

const SESSION_KEY = "shengji:session";
const ACK_TIMEOUT_MS = 8000;

function readStored(): StoredSession | null {
  for (const storage of [sessionStorage, localStorage]) {
    try {
      const raw = storage.getItem(SESSION_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Partial<StoredSession>;
      if (typeof parsed.token === "string" && typeof parsed.code === "string") return { token: parsed.token, code: parsed.code };
    } catch {
      // Ignore unavailable storage or corrupt entries.
    }
  }
  return null;
}

function writeStored(session: StoredSession | null): void {
  for (const storage of [sessionStorage, localStorage]) {
    try {
      if (session) storage.setItem(SESSION_KEY, JSON.stringify(session));
      else storage.removeItem(SESSION_KEY);
    } catch {
      // Storage may be unavailable (private mode); reconnect then only works while the page stays open.
    }
  }
}

const TIMEOUT_ERROR = { ok: false as const, error: { code: "TIMEOUT", message: "The server did not respond. Check your connection." } };

export class OnlineSession {
  private readonly socket: ClientSocket;
  private state: SessionState;
  private readonly listeners = new Set<() => void>();
  private readonly reactionListeners = new Set<(reaction: EmojiReaction) => void>();
  private sequence = 0;
  private stored: StoredSession | null;
  readonly gameClient: GameClient;

  constructor(url?: string) {
    this.stored = readStored();
    this.state = { connection: "connecting", resuming: this.stored !== null, lobby: null, snapshot: null, gongzhu: null, notice: null };
    this.socket = url ? io(url, { autoConnect: false }) : io({ autoConnect: false });

    this.socket.on("connect", () => {
      this.patch({ connection: "connected" });
      void this.resume();
    });
    this.socket.on("disconnect", () => this.patch({ connection: "disconnected" }));
    this.socket.io.on("reconnect_attempt", () => this.patch({ connection: "connecting" }));
    // Back in the lobby the old table is gone; the next one may be a different game.
    this.socket.on("room:update", (lobby) => this.patch(lobby.started ? { lobby } : { lobby, snapshot: null, gongzhu: null }));
    this.socket.on("session:replaced", () => {
      // Another tab took over this seat with the same token; stop auto-resuming here but keep storage for that tab.
      this.stored = null;
      this.patch({ lobby: null, snapshot: null, gongzhu: null, resuming: false, notice: "This seat was opened in another tab or window." });
    });
    this.socket.on("game:update", (update: GameUpdate) => {
      this.patch({ snapshot: { ...update, sequence: ++this.sequence } });
    });
    this.socket.on("gongzhu:update", (update: GongzhuUpdate) => this.patch({ gongzhu: update }));
    this.socket.on("game:reaction", (reaction: EmojiReaction) => {
      for (const listener of this.reactionListeners) listener(reaction);
    });

    this.gameClient = this.createGameClient();
    this.socket.connect();
  }

  // ---- store protocol (useSyncExternalStore) -----------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): SessionState => this.state;

  // ---- room actions ------------------------------------------------------

  async create(name: string, avatar?: Avatar): Promise<JoinResponse> {
    return this.adopt(await this.ack<JoinResponse>("room:create", { name, avatar }));
  }

  async join(name: string, code: string, avatar?: Avatar): Promise<JoinResponse> {
    return this.adopt(await this.ack<JoinResponse>("room:join", { name, code, avatar }));
  }

  /** A private one-deck practice game against three bots, with coaching. */
  async tutorial(name: string, avatar?: Avatar): Promise<JoinResponse> {
    return this.adopt(await this.ack<JoinResponse>("room:tutorial", { name, avatar }));
  }

  async leave(): Promise<void> {
    if (this.socket.connected) await this.ack<SubmitResult>("room:leave");
    this.forget();
  }

  setGame(game: GameKind): Promise<SubmitResult> {
    return this.ack<SubmitResult>("room:setGame", { game });
  }

  setMode(deckMode: DeckMode): Promise<SubmitResult> {
    return this.ack<SubmitResult>("room:setMode", { deckMode });
  }

  setHistory(allowHistory: boolean): Promise<SubmitResult> {
    return this.ack<SubmitResult>("room:setHistory", { allowHistory });
  }

  moveSeat(seat: Seat): Promise<SubmitResult> {
    return this.ack<SubmitResult>("room:moveSeat", { seat });
  }

  setBot(seat: Seat, bot: boolean): Promise<SubmitResult> {
    return this.ack<SubmitResult>("room:setBot", { seat, bot });
  }

  start(): Promise<SubmitResult> {
    return this.ack<SubmitResult>("room:start");
  }

  newMatch(): Promise<SubmitResult> {
    return this.ack<SubmitResult>("room:newMatch");
  }

  /** Development tools; the server rejects these unless it runs in debug mode. */
  debug(action: "addBots" | "autoPlay" | "fastForward"): Promise<SubmitResult> {
    return this.ack<SubmitResult>(`debug:${action}`);
  }

  /** Drops the stored session and returns to the landing screen. */
  forget(notice: string | null = null): void {
    this.stored = null;
    writeStored(null);
    this.sequence = 0;
    this.patch({ lobby: null, snapshot: null, gongzhu: null, resuming: false, notice });
  }

  dismissNotice(): void {
    this.patch({ notice: null });
  }

  dispose(): void {
    this.socket.removeAllListeners();
    this.socket.io.removeAllListeners();
    this.socket.disconnect();
    this.listeners.clear();
    this.reactionListeners.clear();
  }

  // ---------------------------------------------------------------------

  private async resume(): Promise<void> {
    if (!this.stored) return;
    this.patch({ resuming: true });
    const response = await this.ack<JoinResponse>("room:reconnect", { token: this.stored.token });
    if (response.ok) {
      this.patch({ resuming: false });
    } else if (response.error.code === "TIMEOUT") {
      // Keep the token; the next reconnect will retry.
      this.patch({ resuming: false });
    } else {
      const code = this.stored?.code ?? "";
      // Rooms live in server memory: an idle timeout or a server restart (e.g. a free host waking from sleep) drops them.
      this.forget(
        response.error.code === "INVALID_TOKEN"
          ? `Room ${code} has ended — it timed out or the server restarted. Create or join a new room.`
          : `Could not rejoin room ${code}: ${response.error.message}`,
      );
    }
  }

  private adopt(response: JoinResponse): JoinResponse {
    if (response.ok) {
      this.stored = { token: response.token, code: response.code };
      writeStored(this.stored);
      this.patch({ notice: null });
    }
    return response;
  }

  private ack<T>(event: keyof ClientToServerEvents, ...args: unknown[]): Promise<T | typeof TIMEOUT_ERROR> {
    return new Promise((resolve) => {
      // Untyped view of the timed emitter: payloads are already typed by the public methods above.
      const timed = this.socket.timeout(ACK_TIMEOUT_MS) as unknown as { emit: (event: string, ...rest: unknown[]) => void };
      timed.emit(event, ...args, (err: unknown, response: T) => resolve(err ? TIMEOUT_ERROR : response));
    });
  }

  private patch(partial: Partial<SessionState>): void {
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) listener();
  }

  private createGameClient(): GameClient {
    return {
      kind: "socket",
      subscribe: this.subscribe,
      getSnapshot: () => this.state.snapshot,
      send: (intent: TableIntent) => {
        const revision = (this.state.gongzhu ?? this.state.snapshot)?.view.revision ?? 0;
        return this.ack<SubmitResult>("game:intent", { intent, revision });
      },
      sendReaction: (emoji: ReactionEmoji) => this.ack<SubmitResult>("game:react", { emoji }),
      subscribeReactions: (listener: (reaction: EmojiReaction) => void) => {
        this.reactionListeners.add(listener);
        return () => this.reactionListeners.delete(listener);
      },
      dispose: () => {},
    };
  }
}
