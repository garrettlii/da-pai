/**
 * Socket.IO transport. Every inbound payload is treated as untrusted; the
 * RoomManager decides everything. Outbound, each seated player receives only
 * their own projection (getPlayerView) — never the full GameState.
 */
import type { Server, Socket } from "socket.io";
import { getPlayerView } from "@shengji/game-engine";
import { getGongzhuView } from "@shengji/game-engine/gongzhu";
import type { ClientToServerEvents, EmojiReaction, GongzhuTableUpdate, JoinResponse, ServerToClientEvents, SubmitResult, TableUpdate } from "@shengji/shared";
import type { Room, RoomManager } from "./roomManager.js";

export type IoServer = Server<ClientToServerEvents, ServerToClientEvents>;
type IoSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

type Reply<T> = (response: T) => void;

const INTERNAL_ERROR = { ok: false as const, error: { code: "INTERNAL_ERROR", message: "Something went wrong on the server." } };

function replier<T>(ack: unknown): Reply<T> {
  return typeof ack === "function" ? (ack as Reply<T>) : () => {};
}

function field(payload: unknown, key: string): unknown {
  return typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>)[key] : undefined;
}

export function broadcastLobby(io: IoServer, rooms: RoomManager, room: Room): void {
  for (const { seat, connectionId } of rooms.audience(room)) {
    io.to(connectionId).emit("room:update", rooms.lobbyFor(room, seat));
  }
}

export function broadcastGame(io: IoServer, rooms: RoomManager, room: Room, update: TableUpdate | GongzhuTableUpdate): void {
  const meta = rooms.metaFor(room);
  for (const { seat, connectionId } of rooms.audience(room)) {
    if (update.game === "gong-zhu") io.to(connectionId).emit("gongzhu:update", { view: getGongzhuView(update.state, seat), meta });
    else io.to(connectionId).emit("game:update", { view: getPlayerView(update.state, seat), meta, events: update.events });
  }
}

export function broadcastReaction(io: IoServer, rooms: RoomManager, room: Room, reaction: EmojiReaction): void {
  for (const { connectionId } of rooms.audience(room)) {
    io.to(connectionId).emit("game:reaction", reaction);
  }
}

export function attachSocketHandlers(io: IoServer, rooms: RoomManager, log: (message: string, error?: unknown) => void): void {
  io.on("connection", (socket: IoSocket) => {
    const id = socket.id;

    /** Runs a handler, converting unexpected exceptions into an error reply instead of crashing the process. */
    const guarded = <T>(ack: unknown, fn: () => T) => {
      const reply = replier<T | typeof INTERNAL_ERROR>(ack);
      try {
        reply(fn());
      } catch (error) {
        log(`handler failed for ${id}`, error);
        reply(INTERNAL_ERROR);
      }
    };

    socket.on("room:create", (request, ack) => guarded<JoinResponse>(ack, () => rooms.createRoom(field(request, "name"), id, field(request, "avatar"))));
    socket.on("room:tutorial", (request, ack) => guarded<JoinResponse>(ack, () => rooms.createTutorial(field(request, "name"), id, field(request, "avatar"))));
    socket.on("room:join", (request, ack) =>
      guarded<JoinResponse>(ack, () => rooms.joinRoom(field(request, "name"), field(request, "code"), id, field(request, "avatar"))),
    );
    socket.on("room:reconnect", (request, ack) => guarded<JoinResponse>(ack, () => rooms.reconnect(field(request, "token"), id)));
    socket.on("room:leave", (ack) => guarded<SubmitResult>(ack, () => rooms.leave(id)));
    socket.on("room:setGame", (request, ack) => guarded<SubmitResult>(ack, () => rooms.setGame(id, field(request, "game"))));
    socket.on("room:setMode", (request, ack) => guarded<SubmitResult>(ack, () => rooms.setMode(id, field(request, "deckMode"))));
    socket.on("room:setHistory", (request, ack) =>
      guarded<SubmitResult>(ack, () => rooms.setHistory(id, field(request, "allowHistory"))),
    );
    socket.on("room:moveSeat", (request, ack) => guarded<SubmitResult>(ack, () => rooms.moveSeat(id, field(request, "seat"))));
    socket.on("room:setBot", (request, ack) =>
      guarded<SubmitResult>(ack, () => rooms.setSeatBot(id, field(request, "seat"), field(request, "bot"))),
    );
    socket.on("room:start", (ack) => guarded<SubmitResult>(ack, () => rooms.start(id)));
    socket.on("room:newMatch", (ack) => guarded<SubmitResult>(ack, () => rooms.newMatch(id)));
    socket.on("game:intent", (request, ack) =>
      guarded<SubmitResult>(ack, () => rooms.submit(id, field(request, "intent"), field(request, "revision"))),
    );
    socket.on("game:react", (request, ack) => guarded<SubmitResult>(ack, () => rooms.react(id, field(request, "emoji"))));
    socket.on("debug:addBots", (ack) => guarded<SubmitResult>(ack, () => rooms.addBots(id)));
    socket.on("debug:autoPlay", (ack) => guarded<SubmitResult>(ack, () => rooms.autoPlay(id)));
    socket.on("debug:fastForward", (ack) => guarded<SubmitResult>(ack, () => rooms.fastForward(id)));

    socket.on("disconnect", () => {
      try {
        rooms.disconnect(id);
      } catch (error) {
        log(`disconnect cleanup failed for ${id}`, error);
      }
    });
  });
}
