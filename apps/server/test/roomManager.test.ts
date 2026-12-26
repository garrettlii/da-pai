import { describe, expect, it } from "vitest";
import { createSeededRng } from "@shengji/game-engine";
import { ManualScheduler } from "@shengji/shared";
import { RoomManager, type Room } from "../src/roomManager.js";

function manager(options: { idleTimeoutMs?: number; lobbyGraceMs?: number } = {}) {
  let now = 1_000;
  let tokenCounter = 0;
  const rooms = new RoomManager({
    rng: createSeededRng("rooms"),
    tokenFactory: () => `token-${++tokenCounter}`,
    now: () => now,
    scheduler: new ManualScheduler(),
    onLobbyChange: () => {},
    onGameUpdate: () => {},
    ...options,
  });
  return { rooms, advance: (ms: number) => (now += ms) };
}

function shengji(room: Room) {
  if (room.table?.game !== "sheng-ji") throw new Error("no Sheng Ji table");
  return room.table;
}

function fill(rooms: RoomManager) {
  const created = rooms.createRoom("A", "c0");
  if (!created.ok) throw new Error("create failed");
  for (const [i, name] of ["B", "C", "D"].entries()) rooms.joinRoom(name, created.code, `c${i + 1}`);
  return created.code;
}

describe("RoomManager", () => {
  it("deletes a lobby as soon as every human has left", () => {
    const { rooms } = manager();
    const created = rooms.createRoom("A", "c0");
    expect(created.ok).toBe(true);
    rooms.leave("c0");
    expect(rooms.roomCount).toBe(0);
  });

  it("frees disconnected lobby seats after the grace period, keeping them reclaimable before", () => {
    const { rooms, advance } = manager({ lobbyGraceMs: 60_000 });
    const code = fill(rooms);
    const room = rooms.getRoom(code)!;
    const token = room.players[3]!.token!;
    rooms.disconnect("c3");
    advance(30_000);
    rooms.sweep();
    expect(room.players[3]).not.toBeNull();
    expect(rooms.reconnect(token, "c3b")).toMatchObject({ ok: true, seat: 3 });
    rooms.disconnect("c3b");
    advance(60_000);
    rooms.sweep();
    expect(room.players[3]).toBeNull();
    expect(rooms.reconnect(token, "c3c")).toMatchObject({ ok: false, error: { code: "INVALID_TOKEN" } });
  });

  it("keeps a started game's seats across disconnects and deletes it only after the idle timeout", () => {
    const { rooms, advance } = manager({ idleTimeoutMs: 600_000 });
    const code = fill(rooms);
    expect(rooms.start("c0")).toEqual({ ok: true });
    for (const id of ["c0", "c1", "c2", "c3"]) rooms.disconnect(id);
    advance(599_000);
    expect(rooms.sweep()).toEqual([]);
    expect(rooms.getRoom(code)!.players.every((p) => p !== null)).toBe(true);
    advance(1_000);
    expect(rooms.sweep()).toEqual([code]);
    expect(rooms.roomCount).toBe(0);
  });

  it("does not delete a started game while anyone is connected", () => {
    const { rooms, advance } = manager({ idleTimeoutMs: 1_000 });
    const code = fill(rooms);
    rooms.start("c0");
    for (const id of ["c1", "c2", "c3"]) rooms.disconnect(id);
    advance(10_000);
    expect(rooms.sweep()).toEqual([]);
    expect(rooms.getRoom(code)).toBeDefined();
  });

  it("gives host to the reconnecting player when nobody else is connected", () => {
    const { rooms } = manager();
    const code = fill(rooms);
    rooms.start("c0");
    const tokens = rooms.getRoom(code)!.players.map((p) => p!.token!);
    for (const id of ["c0", "c1", "c2", "c3"]) rooms.disconnect(id);
    rooms.reconnect(tokens[2], "x");
    expect(rooms.getRoom(code)!.hostSeat).toBe(2);
  });

  it("a connection holds at most one seat", () => {
    const { rooms } = manager();
    const first = rooms.createRoom("A", "c0");
    const second = rooms.createRoom("A", "c0");
    expect(first.ok && second.ok).toBe(true);
    expect(rooms.roomCount).toBe(1);
  });

  it("after the match is won, the host can send everyone back to the lobby with the same seats", () => {
    const { rooms } = manager();
    const code = fill(rooms);
    expect(rooms.start("c0")).toEqual({ ok: true });
    expect(rooms.newMatch("c0")).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
    const room = rooms.getRoom(code)!;
    // Crafted end state (debug-only replaceState); the engine's own match-end logic is covered in engine tests.
    shengji(room).replaceState({ ...shengji(room).getState(), phase: "MATCH_COMPLETE", matchWinner: "A" });
    expect(rooms.newMatch("c1")).toMatchObject({ ok: false, error: { code: "NOT_HOST" } });
    expect(rooms.newMatch("c0")).toEqual({ ok: true });
    expect(room.table).toBeNull();
    expect(rooms.lobbyFor(room, 0).started).toBe(false);
    expect(room.players.map((p) => p?.name)).toEqual(["A", "B", "C", "D"]);
    expect(rooms.setMode("c0", "one-deck")).toEqual({ ok: true });
    expect(rooms.start("c0")).toEqual({ ok: true });
    expect(shengji(room).getState().rules.deckMode).toBe("one-deck");
  });

  it("reconnecting twice on the same connection keeps the lobby seat", () => {
    const { rooms } = manager();
    const created = rooms.createRoom("A", "c0");
    if (!created.ok) throw new Error("create failed");
    expect(rooms.reconnect(created.token, "c0")).toMatchObject({ ok: true, seat: 0 });
    expect(rooms.reconnect(created.token, "c0")).toMatchObject({ ok: true, seat: 0 });
    expect(rooms.getRoom(created.code)!.players[0]?.connectionId).toBe("c0");
  });

  it("tutorial: a private one-deck game against three bots that starts at once and nobody can join", () => {
    const { rooms } = manager();
    const created = rooms.createTutorial("", "t0");
    if (!created.ok) throw new Error("tutorial failed");
    expect(created.seat).toBe(0);
    const room = rooms.getRoom(created.code)!;
    expect(room.tutorial).toBe(true);
    expect(room.players.map((p) => p?.isBot)).toEqual([false, true, true, true]);
    expect(room.players[0]?.name).toBe("Player");
    expect(shengji(room).getState().rules.deckMode).toBe("one-deck");
    expect(rooms.lobbyFor(room, 0)).toMatchObject({ tutorial: true, started: true });
    // The player is dealt a 2 early (their third card) to practise taking the deal.
    const third = shengji(room).getState().round.deck[8]!;
    expect(third.kind === "standard" && third.rank === "2").toBe(true);
    expect(rooms.joinRoom("Eve", created.code, "e1")).toMatchObject({ ok: false, error: { code: "ROOM_UNAVAILABLE" } });
    // Refreshing the page reclaims the seat; leaving ends the tutorial.
    rooms.disconnect("t0");
    expect(rooms.reconnect(created.token, "t1")).toMatchObject({ ok: true, seat: 0 });
    expect(rooms.leave("t1")).toEqual({ ok: true });
    expect(rooms.roomCount).toBe(0);
  });

  it("lets players move to an open seat and the host fill seats with bots before the match", () => {
    const { rooms } = manager();
    const created = rooms.createRoom("A", "c0");
    if (!created.ok) throw new Error("create failed");
    const joined = rooms.joinRoom("B", created.code, "c1");
    expect(joined).toMatchObject({ ok: true, seat: 1 });
    const room = rooms.getRoom(created.code)!;
    // B moves to South (A's partner); the token follows the seat.
    expect(rooms.moveSeat("c1", 2)).toEqual({ ok: true });
    expect(room.players.map((p) => p?.name ?? null)).toEqual(["A", null, "B", null]);
    expect(rooms.moveSeat("c1", 0)).toMatchObject({ ok: false, error: { code: "SEAT_TAKEN" } });
    rooms.disconnect("c1");
    expect(rooms.reconnect(joined.ok ? joined.token : "", "c1b")).toMatchObject({ ok: true, seat: 2 });
    // The host moving keeps host.
    expect(rooms.moveSeat("c0", 3)).toEqual({ ok: true });
    expect(room.hostSeat).toBe(3);
    // Only the host adds bots, only on open seats.
    expect(rooms.setSeatBot("c1b", 0, true)).toMatchObject({ ok: false, error: { code: "NOT_HOST" } });
    expect(rooms.setSeatBot("c0", 2, true)).toMatchObject({ ok: false, error: { code: "SEAT_TAKEN" } });
    expect(rooms.setSeatBot("c0", 0, true)).toEqual({ ok: true });
    expect(rooms.setSeatBot("c0", 1, true)).toEqual({ ok: true });
    expect(rooms.setSeatBot("c0", 1, false)).toEqual({ ok: true });
    expect(rooms.start("c0")).toMatchObject({ ok: false, error: { code: "NEED_FOUR_PLAYERS" } });
    expect(rooms.setSeatBot("c0", 1, true)).toEqual({ ok: true });
    expect(rooms.start("c0")).toEqual({ ok: true });
    expect(room.table!.isBot(0) && room.table!.isBot(1)).toBe(true);
    expect(rooms.moveSeat("c0", 1)).toMatchObject({ ok: false, error: { code: "GAME_ALREADY_STARTED" } });
  });

  it("a bot plays for a disconnected player until they rejoin by token or by name", () => {
    const { rooms } = manager();
    const code = fill(rooms);
    rooms.start("c0");
    const room = rooms.getRoom(code)!;
    rooms.disconnect("c2");
    expect(room.table!.isBot(2)).toBe(true);
    expect(rooms.metaFor(room).seats[2]).toMatchObject({ isBot: true, connected: false });
    // Rejoining with the same name (any case) reclaims the seat; another name cannot join.
    expect(rooms.joinRoom("Eve", code, "e1")).toMatchObject({ ok: false, error: { code: "ROOM_UNAVAILABLE" } });
    expect(rooms.joinRoom("c", code, "c2b")).toMatchObject({ ok: true, seat: 2 });
    expect(room.table!.isBot(2)).toBe(false);
    // A connected player's name cannot be used to take their seat.
    expect(rooms.joinRoom("B", code, "e2")).toMatchObject({ ok: false, error: { code: "ROOM_UNAVAILABLE" } });
    // With every human gone, nobody stands in and the table waits.
    for (const id of ["c0", "c1", "c2b", "c3"]) rooms.disconnect(id);
    expect([0, 1, 2, 3].some((s) => room.table!.isBot(s as 0))).toBe(false);
  });

  it("lets only the host pick Gong Zhu, plays it, and returns to the lobby only between rounds", () => {
    const scheduler = new ManualScheduler();
    const updates: string[] = [];
    const rooms = new RoomManager({
      rng: createSeededRng("gong-zhu-room"),
      tokenFactory: () => String(Math.random()),
      scheduler,
      onLobbyChange: () => {},
      onGameUpdate: (_room, update) => updates.push(update.game),
    });
    const code = fill(rooms);
    const room = rooms.getRoom(code)!;
    expect(rooms.setGame("c1", "gong-zhu")).toMatchObject({ ok: false, error: { code: "NOT_HOST" } });
    expect(rooms.setGame("c0", "poker")).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
    expect(rooms.setGame("c0", "gong-zhu")).toEqual({ ok: true });
    expect(rooms.lobbyFor(room, 0).game).toBe("gong-zhu");
    for (const id of ["c1", "c2", "c3"]) rooms.disconnect(id);
    expect(rooms.start("c0")).toEqual({ ok: true });
    expect(rooms.setGame("c0", "sheng-ji")).toMatchObject({ ok: false, error: { code: "GAME_ALREADY_STARTED" } });
    expect(rooms.newMatch("c0")).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });

    const table = room.table!;
    if (table.game !== "gong-zhu") throw new Error("wrong table");
    // Bots stand in for the three who left; the host plays the rest.
    while (table.getState().phase === "PLAYING") {
      scheduler.runAll();
      if (table.getState().turn === 0) table.autoPlay(0);
    }
    expect(table.getState().history).toHaveLength(1);
    expect(new Set(updates)).toEqual(new Set(["gong-zhu"]));
    expect(rooms.newMatch("c0")).toEqual({ ok: true });
    expect(room.table).toBeNull();
    expect(rooms.setGame("c0", "sheng-ji")).toEqual({ ok: true });
  });
});
