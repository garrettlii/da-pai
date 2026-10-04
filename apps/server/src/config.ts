import { fileURLToPath } from "node:url";
import { FAST_TIMING } from "@shengji/shared";
import type { ServerOptions } from "./app.js";

function intFromEnv(value: string | undefined, fallback: number): number {
  const parsed = value === undefined ? NaN : Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerOptions {
  const production = env.NODE_ENV === "production";
  const debug = !production && env.SHENGJI_DEBUG === "1";
  return {
    port: intFromEnv(env.PORT, 3001),
    host: env.HOST ?? "0.0.0.0",
    // Debug tools are hard-disabled in production regardless of SHENGJI_DEBUG.
    debug,
    // Faster dealing/reveal/bot pacing for development and E2E runs only.
    timing: debug && env.SHENGJI_FAST === "1" ? FAST_TIMING : undefined,
    // Both src/ (tsx) and dist/ (bundle) sit two levels below apps/.
    staticDir: env.STATIC_DIR ?? fileURLToPath(new URL("../../web/dist", import.meta.url)),
    idleTimeoutMs: intFromEnv(env.ROOM_IDLE_TIMEOUT_MS, 30 * 60 * 1000),
    lobbyGraceMs: intFromEnv(env.LOBBY_GRACE_MS, 60 * 1000),
    logger: env.SHENGJI_QUIET !== "1",
  };
}
