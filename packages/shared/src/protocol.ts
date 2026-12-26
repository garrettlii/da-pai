/**
 * Client ⇄ server protocol. Clients only ever send intentions; the server
 * answers with per-player projections (PlayerGameView) and public events.
 */
import type { DeckMode, GameEvent, PlayerCommand, PlayerGameView, Seat } from "@shengji/game-engine";
import type { GongzhuView } from "@shengji/game-engine/gongzhu";

/** The games a room can play. */
export type GameKind = "sheng-ji" | "gong-zhu";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** A player command without the seat; the server fills in the sender's seat. */
export type PlayerIntent = DistributiveOmit<PlayerCommand, "seat">;

/** Intents handled by the table rather than the engine. */
export type TableIntent = PlayerIntent | { type: "READY_FOR_NEXT_ROUND" };

const MAX_CARD_IDS = 64;
const MAX_CARD_ID_LENGTH = 16;

/**
 * Validates an untrusted intent payload. Only player-level intents are
 * accepted (never system commands such as DEAL_ALL), the seat is never taken
 * from the client, and unknown fields are dropped.
 */
export function parseTableIntent(raw: unknown): TableIntent | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { type, cardIds } = raw as Record<string, unknown>;
  switch (type) {
    case "PASS_DECLARATION":
    case "REVOLT":
    case "READY_FOR_NEXT_ROUND":
      return { type };
    case "DECLARE_TRUMP":
    case "BURY_CARDS":
    case "PLAY_CARDS":
      if (!Array.isArray(cardIds) || cardIds.length === 0 || cardIds.length > MAX_CARD_IDS) return null;
      if (!cardIds.every((id): id is string => typeof id === "string" && id.length <= MAX_CARD_ID_LENGTH)) return null;
      return { type, cardIds: [...cardIds] };
    default:
      return null;
  }
}

export type ReactionEmoji = "laugh" | "sad" | "angry";

export const REACTION_EMOJIS: readonly ReactionEmoji[] = ["laugh", "sad", "angry"];

export interface EmojiReaction {
  id: number;
  seat: Seat;
  emoji: ReactionEmoji;
}

export function parseReactionEmoji(raw: unknown): ReactionEmoji | null {
  return raw === "laugh" || raw === "sad" || raw === "angry" ? raw : null;
}

/** A player's drawn face: each field is an index into a fixed option list (sliders on the title screen). */
export interface Avatar {
  face: number;
  skin: number;
  hair: number;
  shirt: number;
}

/** Number of options per avatar feature; valid values are 0..count-1. */
export const AVATAR_OPTION_COUNTS: Readonly<Record<keyof Avatar, number>> = { face: 6, skin: 6, hair: 6, shirt: 8 };

/** Validates an untrusted avatar; anything malformed or out of range is rejected. */
export function parseAvatar(raw: unknown): Avatar | null {
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const avatar = {} as Avatar;
  for (const key of Object.keys(AVATAR_OPTION_COUNTS) as (keyof Avatar)[]) {
    const value = record[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value >= AVATAR_OPTION_COUNTS[key]) return null;
    avatar[key] = value;
  }
  return avatar;
}

export type ProtocolErrorCode =
  | "STALE_REVISION"
  | "NOT_SEATED"
  | "ROOM_NOT_FOUND"
  | "ROOM_FULL"
  | "ROOM_UNAVAILABLE"
  | "INVALID_NAME"
  | "INVALID_CODE"
  | "INVALID_TOKEN"
  | "SEAT_TAKEN"
  | "NOT_HOST"
  | "NEED_FOUR_PLAYERS"
  | "GAME_ALREADY_STARTED"
  | "GAME_NOT_STARTED"
  | "INVALID_REQUEST";

export interface ErrorInfo {
  /** Engine RuleViolationCode or ProtocolErrorCode. */
  code: string;
  message: string;
}

export type SubmitResult = { ok: true } | { ok: false; error: ErrorInfo };

export interface SeatInfo {
  seat: Seat;
  name: string | null;
  isBot: boolean;
  connected: boolean;
  isHost: boolean;
  /** Human players' chosen face; bots and players without one have none. */
  avatar?: Avatar | null;
}

export interface TableMeta {
  seats: SeatInfo[];
  readyForNextRound: Seat[];
  allowHistory: boolean;
}

export interface GameUpdate {
  view: PlayerGameView;
  meta: TableMeta;
  events: GameEvent[];
}

export interface GongzhuUpdate {
  view: GongzhuView;
  meta: TableMeta;
}

export interface LobbyState {
  code: string;
  game: GameKind;
  /** Sheng Ji only. */
  deckMode: DeckMode;
  seats: SeatInfo[];
  started: boolean;
  /** Whether move history is enabled for players at the table (host-controlled). */
  allowHistory: boolean;
  /** The receiving client's seat. */
  you: Seat;
  /** True when the server exposes development tools (never in production). */
  debug: boolean;
  /** A private practice table: this player against three bots, with coaching. */
  tutorial: boolean;
}

export interface JoinSuccess {
  ok: true;
  code: string;
  seat: Seat;
  /** Private reconnect credential; store locally, never share. */
  token: string;
}

export type JoinResponse = JoinSuccess | { ok: false; error: ErrorInfo };

export interface ClientToServerEvents {
  "room:create": (request: { name: string; avatar?: Avatar }, ack: (response: JoinResponse) => void) => void;
  /** Starts a private one-deck practice game against three bots (the name is optional). */
  "room:tutorial": (request: { name?: string; avatar?: Avatar }, ack: (response: JoinResponse) => void) => void;
  "room:join": (request: { name: string; code: string; avatar?: Avatar }, ack: (response: JoinResponse) => void) => void;
  "room:reconnect": (request: { token: string }, ack: (response: JoinResponse) => void) => void;
  "room:leave": (ack: (response: SubmitResult) => void) => void;
  /** Host only, before the match. */
  "room:setGame": (request: { game: GameKind }, ack: (response: SubmitResult) => void) => void;
  "room:setMode": (request: { deckMode: DeckMode }, ack: (response: SubmitResult) => void) => void;
  "room:setHistory": (request: { allowHistory: boolean }, ack: (response: SubmitResult) => void) => void;
  /** Before the match: move to an open seat. */
  "room:moveSeat": (request: { seat: Seat }, ack: (response: SubmitResult) => void) => void;
  /** Host only, before the match: put a bot in an open seat (bot: true) or remove one (false). */
  "room:setBot": (request: { seat: Seat; bot: boolean }, ack: (response: SubmitResult) => void) => void;
  "room:start": (ack: (response: SubmitResult) => void) => void;
  /** Host only, once a Sheng Ji match is won or between Gong Zhu rounds: everyone returns to the lobby with the same seats. */
  "room:newMatch": (ack: (response: SubmitResult) => void) => void;
  "game:intent": (request: { intent: TableIntent; revision: number }, ack: (response: SubmitResult) => void) => void;
  "game:react": (request: { emoji: ReactionEmoji }, ack: (response: SubmitResult) => void) => void;
  /** Development only: rejected unless the server runs with SHENGJI_DEBUG=1 outside production. */
  "debug:addBots": (ack: (response: SubmitResult) => void) => void;
  "debug:autoPlay": (ack: (response: SubmitResult) => void) => void;
  "debug:fastForward": (ack: (response: SubmitResult) => void) => void;
}

export interface ServerToClientEvents {
  "room:update": (lobby: LobbyState) => void;
  "game:update": (update: GameUpdate) => void;
  "gongzhu:update": (update: GongzhuUpdate) => void;
  "game:reaction": (reaction: EmojiReaction) => void;
  /** This connection's seat was reclaimed by another tab/device using the same token. */
  "session:replaced": () => void;
}
