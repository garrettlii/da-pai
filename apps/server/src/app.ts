import { existsSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import { Server } from "socket.io";
import type { Rng } from "@shengji/game-engine";
import type { TableTiming } from "@shengji/shared";
import { cryptoRng, generateToken } from "./cryptoRng.js";
import { RoomManager } from "./roomManager.js";
import { attachSocketHandlers, broadcastGame, broadcastLobby, broadcastReaction, type IoServer } from "./socketServer.js";

export interface ServerOptions {
  port: number;
  host: string;
  /** Development tools; callers must never enable this in production. */
  debug: boolean;
  /** Built web client to serve (production). Null/missing directory: API only. */
  staticDir: string | null;
  idleTimeoutMs?: number;
  lobbyGraceMs?: number;
  sweepIntervalMs?: number;
  timing?: Partial<TableTiming>;
  rng?: Rng;
  logger?: boolean;
}

export interface RunningServer {
  fastify: FastifyInstance;
  io: IoServer;
  rooms: RoomManager;
  url: string;
  close: () => Promise<void>;
}

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  // trustProxy: behind Render/other reverse proxies, take client IP and protocol from X-Forwarded-*.
  const fastify = Fastify({ logger: options.logger ?? false, trustProxy: true });
  const log = (message: string, error?: unknown) => fastify.log.error({ err: error }, message);

  let io: IoServer | null = null;
  const rooms = new RoomManager({
    rng: options.rng ?? cryptoRng,
    tokenFactory: generateToken,
    debug: options.debug,
    timing: options.timing,
    idleTimeoutMs: options.idleTimeoutMs,
    lobbyGraceMs: options.lobbyGraceMs,
    onLobbyChange: (room) => io && broadcastLobby(io, rooms, room),
    onGameUpdate: (room, update) => io && broadcastGame(io, rooms, room, update),
    onReaction: (room, reaction) => io && broadcastReaction(io, rooms, room, reaction),
    onReplaced: (connectionId) => io?.to(connectionId).emit("session:replaced"),
  });

  fastify.get("/health", async () => ({ ok: true, rooms: rooms.roomCount }));

  // Directory, not index.html: a dev watch build may be mid-rebuild when the server boots.
  if (options.staticDir && existsSync(options.staticDir)) {
    // wildcard: look files up per request, so a rebuilt client (new hashed assets) is served without a restart.
    await fastify.register(fastifyStatic, { root: options.staticDir, wildcard: true });
    // Single-page app: unknown GET routes fall back to index.html.
    fastify.setNotFoundHandler((request, reply) => {
      if (request.method === "GET" && !request.url.startsWith("/socket.io")) return reply.sendFile("index.html");
      return reply.code(404).send({ error: "Not found" });
    });
  }

  io = new Server(fastify.server, {
    // Same-origin only (the Vite dev server proxies /socket.io); no CORS.
    maxHttpBufferSize: 16 * 1024,
    serveClient: false,
  });
  attachSocketHandlers(io, rooms, log);

  const sweepTimer = setInterval(() => rooms.sweep(), options.sweepIntervalMs ?? 60_000);
  sweepTimer.unref();

  const address = await fastify.listen({ port: options.port, host: options.host });

  return {
    fastify,
    io,
    rooms,
    url: address,
    close: async () => {
      clearInterval(sweepTimer);
      rooms.closeAll();
      await new Promise<void>((resolve) => io!.close(() => resolve()));
      await fastify.close().catch(() => {});
    },
  };
}
