import { describe, expect, it } from "vitest";
import { createSeededRng, SEATS, standardCard, type Seat } from "@shengji/game-engine";
import type { GongzhuEvent } from "@shengji/game-engine/gongzhu";
import { GongzhuTable, ManualScheduler, pigTaunt } from "../src/index.js";

function table(botSeats: Seat[]) {
  const scheduler = new ManualScheduler();
  const t = new GongzhuTable({ rng: createSeededRng("table"), botSeats, scheduler });
  t.start();
  return { t, scheduler };
}

describe("GongzhuTable", () => {
  it("plays round after round on its own when every seat is a bot", () => {
    const { t, scheduler } = table([...SEATS]);
    while (t.getState().history.length < 5) expect(scheduler.step()).toBe(true);
    const { totals, history } = t.getState();
    expect(totals).toEqual(SEATS.map((s) => history.reduce((sum, r) => sum + r[s], 0)));
  });

  it("waits for a human's turn and rejects stale, multi-card and foreign moves", () => {
    const { t, scheduler } = table([1, 2, 3]);
    scheduler.runAll();
    const { turn, revision } = t.getState();
    expect(turn).toBe(0);
    const card = t.getView(0).hand[0]!.id;
    expect(t.submit(0, { type: "PLAY_CARDS", cardIds: [card] }, revision - 1)).toMatchObject({ error: { code: "STALE_REVISION" } });
    expect(t.submit(0, { type: "PLAY_CARDS", cardIds: [card, card] })).toMatchObject({ error: { code: "WRONG_CARD_COUNT" } });
    expect(t.submit(0, { type: "REVOLT" })).toMatchObject({ error: { code: "INVALID_REQUEST" } });
    expect(t.submit(0, { type: "READY_FOR_NEXT_ROUND" })).toMatchObject({ error: { code: "WRONG_PHASE" } });
    expect(t.autoPlay(0)).toEqual({ ok: true });
  });

  it("deals the next round once every present human is ready, not before", () => {
    const { t, scheduler } = table([2, 3]);
    expect(t.fastForwardToFinalTrick()).toEqual({ ok: true });
    while (t.getState().phase === "PLAYING") {
      scheduler.runAll();
      const turn = t.getState().turn;
      if (turn === 0 || turn === 1) t.autoPlay(turn);
    }
    t.submit(0, { type: "READY_FOR_NEXT_ROUND" });
    scheduler.runAll();
    expect(t.getState().roundNumber).toBe(1);
    t.setPresent(1, false);
    scheduler.step();
    expect(t.getState().roundNumber).toBe(2);
    expect(t.getReadySeats()).toEqual([]);
  });
});

describe("pigTaunt", () => {
  const always = { nextInt: () => 0 };
  const caught = (winner: Seat): GongzhuEvent[] => [
    { type: "TRICK_COMPLETED", trick: { winner, plays: [{ seat: 0, card: standardCard("spades", "Q") }, { seat: 1, card: standardCard("spades", "A") }] } },
  ];
  it("only ever speaks for bots: the thrower laughs, else the catcher sulks", () => {
    expect(pigTaunt(caught(1), () => true, always)).toEqual({ seat: 0, emoji: "laugh" });
    expect(pigTaunt(caught(1), (s) => s === 1, always)?.seat).toBe(1);
    expect(pigTaunt(caught(1), () => false, always)).toBeNull();
    expect(pigTaunt([], () => true, always)).toBeNull();
  });
});
