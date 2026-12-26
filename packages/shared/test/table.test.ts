import { describe, expect, it } from "vitest";
import { arrangeDeck, createSeededRng, parseCards, SEATS, type Seat } from "@shengji/game-engine";
import { GameTable, INSTANT_TIMING, ManualScheduler, DEFAULT_TIMING } from "../src/index.js";

function table(botSeats: Seat[], mode: "one-deck" | "two-deck" = "one-deck", timing = INSTANT_TIMING) {
  const scheduler = new ManualScheduler();
  const t = new GameTable({ deckMode: mode, rng: createSeededRng(`table-${mode}`), botSeats, timing, scheduler });
  return { t, scheduler };
}

describe("GameTable", () => {
  it("an all-bot table plays rounds on its own", () => {
    for (const mode of ["one-deck", "two-deck"] as const) {
      const { t, scheduler } = table([...SEATS], mode, DEFAULT_TIMING);
      t.start();
      for (let i = 0; i < 200_000 && t.getState().roundNumber < 3 && t.getState().phase !== "MATCH_COMPLETE"; i++) {
        if (!scheduler.step()) break;
      }
      expect(t.getState().roundNumber).toBeGreaterThanOrEqual(3);
      t.destroy();
    }
  });

  it("waits for the human seat and accepts their actions", () => {
    const { t, scheduler } = table([1, 2, 3]);
    t.start();
    scheduler.runAll(10_000);
    const s = t.getState();
    // Either the human must bury (dealer) or it is the human's turn to play.
    expect(["DEALER_BURY", "PLAYING"]).toContain(s.phase);
    expect(s.round.turn).toBe(0);
    expect(scheduler.pending).toBe(0);
    expect(t.autoPlay(0).ok).toBe(true);
  });

  it("rejects stale turn-based intents", () => {
    const { t, scheduler } = table([1, 2, 3]);
    t.start();
    scheduler.runAll(10_000);
    const view = t.getView(0);
    const cardIds = view.phase === "DEALER_BURY" ? view.hand.slice(0, view.rules.kittySize).map((c) => c.id) : [view.hand[0]!.id];
    const type = view.phase === "DEALER_BURY" ? "BURY_CARDS" : "PLAY_CARDS";
    const stale = t.submit(0, { type, cardIds } as never, view.revision - 1);
    expect(stale).toMatchObject({ ok: false, error: { code: "STALE_REVISION" } });
  });

  it("gates the next round on human readiness", () => {
    const { t, scheduler } = table([1, 2, 3]);
    t.start();
    for (let guard = 0; guard < 500 && t.getState().phase !== "ROUND_SCORING"; guard++) {
      scheduler.runAll(10_000);
      if (t.getState().phase !== "ROUND_SCORING") expect(t.autoPlay(0).ok).toBe(true);
    }
    expect(t.getState().phase).toBe("ROUND_SCORING");
    scheduler.runAll(10_000);
    expect(t.getState().phase).toBe("ROUND_SCORING");
    expect(t.submit(0, { type: "READY_FOR_NEXT_ROUND" }).ok).toBe(true);
    scheduler.runAll(1);
    expect(t.getState().roundNumber).toBe(2);
  });

  it("absent humans do not block the next round", () => {
    const { t, scheduler } = table([1, 2, 3]);
    t.start();
    for (let guard = 0; guard < 500 && t.getState().phase !== "ROUND_SCORING"; guard++) {
      scheduler.runAll(10_000);
      if (t.getState().phase !== "ROUND_SCORING") t.autoPlay(0);
    }
    t.setPresent(0, false);
    scheduler.runAll(1);
    expect(t.getState().roundNumber).toBe(2);
  });

  it("fast-forwards to the final trick", () => {
    const { t, scheduler } = table([1, 2, 3], "two-deck");
    t.start();
    expect(t.fastForwardToFinalTrick().ok).toBe(true);
    const s = t.getState();
    expect(s.phase).toBe("PLAYING");
    expect(s.round.hands.every((h) => h.length === 1)).toBe(true);
    scheduler.runAll(10_000);
  });

  describe("revolting (造反)", () => {
    /** One deck, seat 1 (a bot) deals; `poorSeat` holds no points and the kitty's 2 sets trump. Stops when burying starts. */
    function atBury(poorSeat: Seat, botDeclareChanceDuringDeal?: number) {
      const scheduler = new ManualScheduler();
      const poor = parseCards("3S 4S 6S 8S 9S JS QS AS 3H 4H 6H 8H");
      const initialDeck = arrangeDeck({ deckMode: "one-deck", dealer: 1, hands: { [poorSeat]: poor }, kitty: parseCards("2S 2H 2C 2D") });
      const t = new GameTable({
        deckMode: "one-deck",
        rng: createSeededRng("revolt"),
        botSeats: [1, 2, 3],
        timing: DEFAULT_TIMING,
        scheduler,
        initialDeck,
        firstDealer: 1,
        botDeclareChanceDuringDeal,
      });
      t.start();
      for (let i = 0; i < 1000 && t.getState().phase !== "DEALER_BURY"; i++) scheduler.step();
      return { t, scheduler };
    }

    it("a bot dealer waits before burying, so a human can revolt", () => {
      const { t, scheduler } = atBury(0);
      scheduler.advance(DEFAULT_TIMING.revoltWindowMs - 1);
      expect(t.getState().phase).toBe("DEALER_BURY");
      expect(t.submit(0, { type: "REVOLT" }).ok).toBe(true);
      expect(t.getState()).toMatchObject({ phase: "DEALING_AND_DECLARING", round: { redeals: 1, dealerByDeclaration: true } });
      scheduler.runAll(10_000);
    });

    it("an attacking bot with no points revolts, except at a tutorial table", () => {
      const { t, scheduler } = atBury(2); // seat 2 attacks: seat 1 deals
      scheduler.advance(DEFAULT_TIMING.botDelayMs);
      expect(t.getState().round.redeals).toBe(1);
      const tutorial = atBury(2, 0);
      tutorial.scheduler.advance(DEFAULT_TIMING.revoltWindowMs);
      expect(tutorial.t.getState()).toMatchObject({ phase: "PLAYING", round: { redeals: 0 } });
    });
  });

  describe("first round (抢庄)", () => {
    /** Only North (the human) holds a 2; the other 2s are in the kitty. */
    function onlyHumanCanDeclare() {
      const scheduler = new ManualScheduler();
      const initialDeck = arrangeDeck({ deckMode: "one-deck", dealer: 0, hands: { 0: parseCards("2H") }, kitty: parseCards("2S 2C 2D") });
      const t = new GameTable({ deckMode: "one-deck", rng: createSeededRng("steal"), botSeats: [1, 2, 3], timing: DEFAULT_TIMING, scheduler, initialDeck });
      t.start();
      for (let i = 0; i < 1000 && t.getState().phase === "DEALING_AND_DECLARING"; i++) scheduler.step();
      return { t, scheduler };
    }

    it("a human can take the deal during the last call after dealing", () => {
      const { t } = onlyHumanCanDeclare();
      expect(t.getState().phase).toBe("TRUMP_FINALIZATION");
      expect(t.getState().round.trump).toBeNull();
      expect(t.submit(0, { type: "DECLARE_TRUMP", cardIds: ["0-2H"] }).ok).toBe(true);
      const s = t.getState();
      expect([s.phase, s.dealer, s.defendingTeam]).toEqual(["DEALER_BURY", 0, "A"]);
    });

    it("if nobody declares before the window closes, the cards are redealt", () => {
      const { t, scheduler } = onlyHumanCanDeclare();
      scheduler.advance(DEFAULT_TIMING.finalizationWindowMs);
      const s = t.getState();
      expect(s.phase).toBe("DEALING_AND_DECLARING");
      expect([s.roundNumber, s.round.redeals, s.round.dealtCount]).toEqual([1, 1, 0]);
    });

    it("human-first tables (tutorial) give the human the whole last call; bots take the deal when it closes", () => {
      const scheduler = new ManualScheduler();
      const initialDeck = arrangeDeck({ deckMode: "one-deck", dealer: 0, hands: { 0: parseCards("2H"), 1: parseCards("2S") }, kitty: parseCards("2C 2D") });
      const t = new GameTable({
        deckMode: "one-deck",
        rng: createSeededRng("steal"),
        botSeats: [1, 2, 3],
        timing: DEFAULT_TIMING,
        scheduler,
        initialDeck,
        botDeclareChanceDuringDeal: 0,
      });
      t.start();
      for (let i = 0; i < 1000 && t.getState().phase === "DEALING_AND_DECLARING"; i++) scheduler.step();
      expect(t.getState().phase).toBe("TRUMP_FINALIZATION");
      scheduler.advance(DEFAULT_TIMING.finalizationWindowMs - 1);
      expect(t.getState().round.trump).toBeNull();
      scheduler.advance(1);
      expect(t.getState()).toMatchObject({ phase: "DEALER_BURY", dealer: 1 });
    });

    it("an all-bot instant table never gets stuck redealing", () => {
      const { t, scheduler } = table([...SEATS]);
      t.start();
      for (let i = 0; i < 10_000 && t.getState().phase !== "PLAYING"; i++) scheduler.step();
      expect(t.getState().phase).toBe("PLAYING");
      expect(t.getState().round.declarationHistory.length).toBeGreaterThan(0);
    });
  });
});
