import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { io as connect, type Socket } from "socket.io-client";
import { chooseBotCommand, createSeededRng, SEATS, type GamePhase, type PlayerGameView, type Seat } from "@shengji/game-engine";
import {
  INSTANT_TIMING,
  type ClientToServerEvents,
  type GameUpdate,
  type JoinResponse,
  type LobbyState,
  type ServerToClientEvents,
  type SubmitResult,
} from "@shengji/shared";
import { startServer, type RunningServer } from "../src/app.js";

// Instant dealing, but a real declaration window: in the first round (抢庄) a
// zero-length window would redeal before any client could take the deal.
const TEST_TIMING = { ...INSTANT_TIMING, finalizationWindowMs: 3000 };

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const CARD_ID = /"(\d-(?:10|[2-9JQKA])[SHDC]|\d-[SB]J)"/g;

async function waitUntil(check: () => boolean, label: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

class TestClient {
  lobby: LobbyState | null = null;
  update: GameUpdate | null = null;
  rawUpdates: string[] = [];
  seat: Seat | null = null;
  token: string | null = null;
  code: string | null = null;

  private constructor(readonly socket: ClientSocket) {
    socket.on("room:update", (lobby) => {
      this.lobby = lobby;
    });
    socket.on("game:update", (update) => {
      this.update = update;
      this.rawUpdates.push(JSON.stringify(update));
    });
  }

  static async open(url: string): Promise<TestClient> {
    const socket: ClientSocket = connect(url, { transports: ["websocket"], reconnection: false, forceNew: true });
    await new Promise<void>((resolve, reject) => {
      socket.once("connect", () => resolve());
      socket.once("connect_error", reject);
    });
    return new TestClient(socket);
  }

  get view(): PlayerGameView | null {
    return this.update?.view ?? null;
  }

  private remember(response: JoinResponse): JoinResponse {
    if (response.ok) {
      this.seat = response.seat;
      this.token = response.token;
      this.code = response.code;
    }
    return response;
  }

  async create(name: string) {
    return this.remember(await this.socket.timeout(5000).emitWithAck("room:create", { name }));
  }
  async join(name: string, code: string) {
    return this.remember(await this.socket.timeout(5000).emitWithAck("room:join", { name, code }));
  }
  async reconnect(token: string) {
    return this.remember(await this.socket.timeout(5000).emitWithAck("room:reconnect", { token }));
  }
  start(): Promise<SubmitResult> {
    return this.socket.timeout(5000).emitWithAck("room:start");
  }
  intent(intent: unknown, revision = this.view?.revision ?? 0): Promise<SubmitResult> {
    return this.socket.timeout(5000).emitWithAck("game:intent", { intent, revision } as never);
  }
  close() {
    this.socket.disconnect();
  }
}

let server: RunningServer;
const clients: TestClient[] = [];

async function open(): Promise<TestClient> {
  const c = await TestClient.open(server.url);
  clients.push(c);
  return c;
}

async function fullRoom(): Promise<TestClient[]> {
  const host = await open();
  const created = await host.create("Alice");
  expect(created.ok).toBe(true);
  const others = await Promise.all(["Bob", "Carol", "Dan"].map(async () => open()));
  for (const [i, c] of others.entries()) {
    expect((await c.join(["Bob", "Carol", "Dan"][i]!, host.code!.toLowerCase())).ok).toBe(true);
  }
  const all = [host, ...others];
  await waitUntil(() => all.every((c) => c.lobby?.seats.every((s) => s.name !== null)), "lobby to fill");
  return all;
}

/** Each client acts only from its own projection, like a real browser would. */
async function drive(all: TestClient[], until: (phase: GamePhase) => boolean, timeoutMs = 20_000): Promise<void> {
  const rng = createSeededRng("drive");
  const deadline = Date.now() + timeoutMs;
  while (!until(all[0]!.view?.phase ?? "DEALING_AND_DECLARING")) {
    if (Date.now() > deadline) throw new Error(`drive timed out in ${all[0]!.view?.phase}`);
    let acted = false;
    for (const c of all) {
      const view = c.view;
      if (!view) continue;
      const command = chooseBotCommand(view, rng, { declareChance: 0 });
      if (!command) continue;
      const { seat: _seat, ...intent } = command;
      const result = await c.intent(intent, view.revision);
      // Declarations and passes race each other in real time (抢庄), so a client acting on a
      // slightly old view may lose; turn-based actions may only fail on a stale revision.
      const racy = command.type === "DECLARE_TRUMP" || command.type === "PASS_DECLARATION" || command.type === "REVOLT";
      if (!result.ok && !racy && result.error.code !== "STALE_REVISION") throw new Error(`${command.type}: ${result.error.message}`);
      acted = true;
    }
    if (!acted) await new Promise((r) => setTimeout(r, 5));
  }
}

beforeEach(async () => {
  server = await startServer({
    port: 0,
    host: "127.0.0.1",
    debug: false,
    staticDir: null,
    timing: TEST_TIMING,
    rng: createSeededRng("server-test"),
    logger: false,
  });
});

afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await server.close();
});

describe("rooms and lobby", () => {
  it("creates rooms with 6-character unambiguous codes and joins case-insensitively", async () => {
    const all = await fullRoom();
    const code = all[0]!.code!;
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
    expect(all.map((c) => c.seat)).toEqual([0, 1, 2, 3]);
    const lobby = all[2]!.lobby!;
    expect(lobby.code).toBe(code);
    expect(lobby.you).toBe(2);
    expect(lobby.seats.map((s) => s.name)).toEqual(["Alice", "Bob", "Carol", "Dan"]);
    expect(lobby.seats.map((s) => s.isHost)).toEqual([true, false, false, false]);
    expect(lobby.debug).toBe(false);
  });

  it("validates joins: room exists, has space, valid name and code", async () => {
    const all = await fullRoom();
    const extra = await open();
    expect(await extra.join("Eve", all[0]!.code!)).toMatchObject({ ok: false, error: { code: "ROOM_FULL" } });
    expect(await extra.join("Eve", "ZZZZZZ")).toMatchObject({ ok: false, error: { code: "ROOM_NOT_FOUND" } });
    expect(await extra.join("Eve", "O0I1")).toMatchObject({ ok: false, error: { code: "INVALID_CODE" } });
    expect(await extra.join("   ", all[0]!.code!)).toMatchObject({ ok: false, error: { code: "INVALID_NAME" } });
    expect(await extra.create("x".repeat(21))).toMatchObject({ ok: false, error: { code: "INVALID_NAME" } });
  });

  it("only the host chooses the mode or starts, and start needs exactly four players", async () => {
    const host = await open();
    await host.create("Alice");
    const guest = await open();
    await guest.join("Bob", host.code!);
    expect(await host.start()).toMatchObject({ ok: false, error: { code: "NEED_FOUR_PLAYERS" } });
    expect(await guest.socket.emitWithAck("room:setMode", { deckMode: "one-deck" })).toMatchObject({ ok: false, error: { code: "NOT_HOST" } });
    expect(await host.socket.emitWithAck("room:setMode", { deckMode: "one-deck" })).toEqual({ ok: true });
    await waitUntil(() => guest.lobby?.deckMode === "one-deck", "mode broadcast");
    expect(await guest.start()).toMatchObject({ ok: false, error: { code: "NOT_HOST" } });
  });

  it("locks the mode once the match begins and rejects late joiners", async () => {
    const all = await fullRoom();
    expect(await all[0]!.socket.emitWithAck("room:setMode", { deckMode: "one-deck" })).toEqual({ ok: true });
    expect(await all[0]!.start()).toEqual({ ok: true });
    expect(await all[0]!.socket.emitWithAck("room:setMode", { deckMode: "two-deck" })).toMatchObject({
      ok: false,
      error: { code: "GAME_ALREADY_STARTED" },
    });
    await waitUntil(() => all.every((c) => c.view !== null), "first game update");
    expect(all[1]!.view!.rules.deckMode).toBe("one-deck");
    const late = await open();
    expect(await late.join("Eve", all[0]!.code!)).toMatchObject({ ok: false, error: { code: "ROOM_UNAVAILABLE" } });
  });

  it("transfers host when the host disconnects, and frees lobby seats on leave", async () => {
    const all = await fullRoom();
    all[0]!.close();
    await waitUntil(() => all[1]!.lobby?.seats[1]?.isHost === true, "host transfer");
    expect(all[1]!.lobby!.seats[0]!.connected).toBe(false);
    expect(await all[3]!.socket.emitWithAck("room:leave")).toEqual({ ok: true });
    await waitUntil(() => all[1]!.lobby?.seats[3]?.name === null, "seat freed");
  });

  it("rejects debug tools when the server is not in debug mode", async () => {
    const host = await open();
    await host.create("Alice");
    expect(await host.socket.emitWithAck("debug:addBots")).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
  });
});

describe("authoritative game over sockets", () => {
  it("plays a full round with every client acting only on its own projection", async () => {
    const all = await fullRoom();
    await all[0]!.socket.emitWithAck("room:setMode", { deckMode: "one-deck" });
    expect(await all[0]!.start()).toEqual({ ok: true });
    await drive(all, (phase) => phase === "ROUND_SCORING" || phase === "MATCH_COMPLETE");
    await waitUntil(() => all.every((c) => c.view?.roundResult != null), "round results");
    const results = all.map((c) => c.view!.roundResult!);
    expect(new Set(results.map((r) => JSON.stringify(r))).size).toBe(1);
    // Everyone readies up; the next round starts with roles swapped.
    for (const c of all) expect(await c.intent({ type: "READY_FOR_NEXT_ROUND" })).toEqual({ ok: true });
    await waitUntil(() => all.every((c) => c.view?.roundNumber === 2), "round 2");
    expect(all[0]!.view!.defendingTeam).toBe(results[0]!.nextDefendingTeam);
  });

  it("never sends a player anyone else's hidden cards", async () => {
    const all = await fullRoom();
    expect(await all[0]!.start()).toEqual({ ok: true });
    await drive(all, (phase) => phase === "DEALER_BURY");
    await waitUntil(() => all.every((c) => c.view?.phase === "DEALER_BURY"), "bury phase everywhere");
    const table = server.rooms.getRoom(all[0]!.code!)!.table!;
    if (table.game !== "sheng-ji") throw new Error("wrong table");
    const state = table.getState();
    for (const c of all) {
      const seat = c.seat!;
      const view = c.view!;
      expect(view.hand.map((x) => x.id).sort()).toEqual(state.round.hands[seat].map((x) => x.id).sort());
      const allowed = new Set([
        ...view.hand.map((x) => x.id),
        ...view.revealedKitty.map((x) => x.id),
        ...view.declarationHistory.flatMap((d) => d.cards.map((x) => x.id)),
      ]);
      let seen = 0;
      for (const raw of c.rawUpdates) {
        for (const [, id] of raw.matchAll(CARD_ID)) {
          // Revealed kitty and declared cards are public; everything else must be this player's own.
          if (!allowed.has(id!)) throw new Error(`seat ${seat} received hidden card ${id}`);
          seen++;
        }
        expect(raw).not.toContain('"deck"');
        expect(raw).not.toContain('"hands"');
      }
      expect(seen).toBeGreaterThanOrEqual(view.hand.length);
    }
  });

  it("rejects stale actions, system commands and seat spoofing", async () => {
    const all = await fullRoom();
    await all[0]!.socket.emitWithAck("room:setMode", { deckMode: "one-deck" });
    expect(await all[0]!.start()).toEqual({ ok: true });
    await drive(all, (phase) => phase === "PLAYING");
    const leader = all.find((c) => c.view!.turn === c.seat)!;
    const other = all.find((c) => c !== leader)!;
    const view = leader.view!;
    const card = view.hand[0]!.id;

    expect(await leader.intent({ type: "DEAL_ALL" })).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
    expect(await leader.intent({ type: "START_NEXT_ROUND" })).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
    expect(await leader.intent({ type: "PLAY_CARDS", cardIds: "nope" })).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
    // A client cannot act for another seat by naming it.
    expect(await other.intent({ type: "PLAY_CARDS", cardIds: [card], seat: leader.seat })).toMatchObject({ ok: false });
    expect(await leader.intent({ type: "PLAY_CARDS", cardIds: [card] }, view.revision - 1)).toMatchObject({
      ok: false,
      error: { code: "STALE_REVISION" },
    });
    expect(await leader.intent({ type: "PLAY_CARDS", cardIds: [card] }, view.revision)).toEqual({ ok: true });
    // Double submit with the same (now outdated) revision is rejected.
    expect(await leader.intent({ type: "PLAY_CARDS", cardIds: [view.hand[1]!.id] }, view.revision)).toMatchObject({
      ok: false,
      error: { code: "STALE_REVISION" },
    });
  });

  it("reconnect tokens reclaim the same seat and hand; room codes do not", async () => {
    const all = await fullRoom();
    await all[0]!.socket.emitWithAck("room:setMode", { deckMode: "one-deck" });
    expect(await all[0]!.start()).toEqual({ ok: true });
    await drive(all, (phase) => phase === "PLAYING");
    const victim = all[2]!;
    const handBefore = victim.view!.hand.map((c) => c.id);
    victim.close();
    await waitUntil(() => all[0]!.update?.meta.seats[2]?.connected === false, "disconnect noticed");

    const intruder = await open();
    expect(await intruder.join("Mallory", all[0]!.code!)).toMatchObject({ ok: false, error: { code: "ROOM_UNAVAILABLE" } });
    expect(await intruder.reconnect("not-a-token")).toMatchObject({ ok: false, error: { code: "INVALID_TOKEN" } });

    const back = await open();
    expect(await back.reconnect(victim.token!)).toMatchObject({ ok: true, seat: 2, code: all[0]!.code });
    await waitUntil(() => back.view !== null && back.lobby !== null, "fresh projection");
    expect(back.view!.seat).toBe(2);
    expect(back.view!.hand.map((c) => c.id)).toEqual(handBefore);
    expect(back.lobby!.started).toBe(true);
    await waitUntil(() => all[0]!.update?.meta.seats[2]?.connected === true, "reconnect noticed");

    // The same token used from a second tab takes over the seat; the old tab is told.
    let replaced = false;
    back.socket.on("session:replaced", () => {
      replaced = true;
    });
    const duplicate = await open();
    expect(await duplicate.reconnect(victim.token!)).toMatchObject({ ok: true, seat: 2 });
    await waitUntil(() => replaced, "old tab notified");
    expect(await back.intent({ type: "PASS_DECLARATION" })).toMatchObject({ ok: false, error: { code: "NOT_SEATED" } });
  });
});

describe("debug mode", () => {
  it("fills empty seats with bots and plays them", async () => {
    await server.close();
    server = await startServer({
      port: 0,
      host: "127.0.0.1",
      debug: true,
      staticDir: null,
      timing: TEST_TIMING,
      rng: createSeededRng("server-debug"),
      logger: false,
    });
    const host = await open();
    await host.create("Solo");
    expect(host.lobby?.debug ?? (await waitUntil(() => host.lobby !== null, "lobby"), host.lobby!.debug)).toBe(true);
    expect(await host.socket.emitWithAck("debug:addBots")).toEqual({ ok: true });
    await host.socket.emitWithAck("room:setMode", { deckMode: "one-deck" });
    expect(await host.start()).toEqual({ ok: true });
    await drive([host], (phase) => phase === "ROUND_SCORING" || phase === "MATCH_COMPLETE");
    expect(SEATS.every((s) => host.update!.meta.seats[s]!.connected)).toBe(true);
  });
});
