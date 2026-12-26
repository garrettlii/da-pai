import { expect, test } from "@playwright/test";
import { getDeclarationOptions, roundOutcome, teamOf } from "../packages/game-engine/src/index.js";
import { closePlayers, createRoom, declareFromHand, joinRoom, openPlayers, playUntil, viewOf, type Player } from "./helpers.js";

const NAMES = ["Alice", "Bob", "Carol", "Dan"];

async function setUpRoom(players: Player[], mode: "one-deck" | "two-deck"): Promise<string> {
  const [host, ...guests] = players as [Player, ...Player[]];
  const code = await createRoom(host);
  await expect(host.page.getByTestId("start-game")).toBeDisabled();
  for (const [i, guest] of guests.entries()) {
    // Codes are case-insensitive.
    await joinRoom(guest, i === 0 ? code.toLowerCase() : code);
  }
  await expect(host.page.getByTestId("lobby-seat-3")).toContainText("Dan");
  await expect(host.page.getByTestId("lobby-seat-0")).toContainText("Host");

  // Only the host chooses the mode.
  await expect(guests[0]!.page.getByTestId("mode-one-deck")).toBeDisabled();
  await host.page.getByTestId(`mode-${mode}`).click(); // server-controlled: updates after the round trip
  await expect(host.page.getByTestId(`mode-${mode}`)).toBeChecked();
  for (const guest of guests) await expect(guest.page.getByTestId(`mode-${mode}`)).toBeChecked();

  await expect(guests[0]!.page.getByTestId("start-game")).toHaveCount(0);
  await host.page.getByTestId("start-game").click();
  for (const p of players) await expect(p.page.getByTestId("status-bar")).toBeVisible();
  return code;
}

async function expectPrivateHands(players: Player[], expectedPerPlayer: number): Promise<void> {
  const views = await Promise.all(players.map((p) => viewOf(p.page)));
  const ids = views.flatMap((v) => v!.hand.map((c) => c.id));
  expect(new Set(ids).size).toBe(ids.length);
  views.forEach((v, seat) => {
    expect(v!.seat).toBe(seat);
    expect(v!.hand).toHaveLength(expectedPerPlayer);
    // Other hands are only ever counts.
    expect(v!.handCounts).toEqual([expectedPerPlayer, expectedPerPlayer, expectedPerPlayer, expectedPerPlayer]);
  });
}

test("four browsers play a full one-deck round, reconnect mid-round, and hand off roles", async ({ browser }) => {
  const players = await openPlayers(browser, NAMES);
  try {
    await setUpRoom(players, "one-deck");
    for (const p of players) await p.page.waitForFunction(() => window.__SHENGJI_VIEW__?.dealtCount === 48);
    const dealt = await Promise.all(players.map((p) => viewOf(p.page)));
    if (dealt.every((v) => v!.phase === "DEALING_AND_DECLARING" || v!.phase === "TRUMP_FINALIZATION")) {
      await expectPrivateHands(players, 12);
    }

    let reconnected = false;
    await playUntil(players, (v) => v.phase === "ROUND_SCORING" || v.phase === "MATCH_COMPLETE", {
      seed: "one-deck",
      onStep: async () => {
        // Partway through the tricks, Carol's tab dies and comes back.
        const carol = players[2]!;
        if (reconnected) return;
        const views = await Promise.all(players.map((p) => viewOf(p.page)));
        const view = views[2];
        if (!view || view.phase !== "PLAYING" || view.completedTricks.length < 3) return;
        // Not on her turn: the stand-in bot would play one of her cards. Her own page may lag, so ask the freshest view.
        const latest = views.reduce((a, b) => ((b?.revision ?? -1) > (a?.revision ?? -1) ? b : a));
        if (latest!.turn === 2) return;
        reconnected = true;
        const handBefore = view.hand.map((c) => c.id).sort();
        await carol.page.close();
        await expect(players[0]!.page.getByTestId("seat-2")).toHaveAttribute("aria-label", /disconnected/);
        carol.page = await carol.context.newPage();
        await carol.page.goto("/");
        await carol.page.waitForFunction(() => !!window.__SHENGJI_VIEW__);
        const after = (await viewOf(carol.page))!;
        expect(after.seat).toBe(2);
        expect(after.hand.map((c) => c.id).sort()).toEqual(handBefore);
        await expect(players[0]!.page.getByTestId("seat-2")).not.toHaveAttribute("aria-label", /disconnected/);
      },
    });
    expect(reconnected).toBe(true);

    // Every browser shows the same round summary.
    for (const p of players) await expect(p.page.getByTestId("round-summary")).toBeVisible();
    const results = await Promise.all(players.map(async (p) => JSON.stringify((await viewOf(p.page))!.roundResult)));
    expect(new Set(results).size).toBe(1);
    const finalView = (await viewOf(players[0]!.page))!;
    const result = finalView.roundResult!;
    // 抢庄: whoever's declaration set trump took the deal, and their team defended.
    expect(result.dealer).toBe(finalView.declarationHistory.at(-1)!.seat);
    expect(result.defendingTeam).toBe(teamOf(result.dealer));
    // Traditional ladder: below the threshold the defenders hold and gain; otherwise the attackers take over.
    const outcome = roundOutcome(result.finalAttackScore, finalView.rules);
    expect(result.defendersHeld).toBe(result.finalAttackScore < result.threshold);
    expect(result.defendersHeld).toBe(outcome.defendersHeld);
    expect(result.defendersHeld ? result.defenderLevelsGained : result.levelsGained).toBe(outcome.levels);
    expect(result.nextDefendingTeam).toBe(result.defendersHeld ? result.defendingTeam : result.attackingTeam);
    // Defenders hold → the dealer's partner deals; attackers take over → the next seat.
    expect(result.nextDealer).toBe((result.dealer + (result.defendersHeld ? 2 : 1)) % 4);
    expect(finalView.teamLevels[result.defendingTeam]).toBe(result.defendingLevelAfter);
    expect(finalView.teamLevels[result.attackingTeam]).toBe(result.attackingLevelAfter);

    // Everyone continues; round 2 starts with the roles and dealer the summary announced.
    await playUntil(players, (v) => v.roundNumber === 2, { seed: "continue" });
    for (const p of players) {
      const v = (await viewOf(p.page))!;
      expect(v.defendingTeam).toBe(result.nextDefendingTeam);
      expect(v.dealer).toBe(result.nextDealer);
      expect(v.levelRank).toBe(v.teamLevels[result.nextDefendingTeam]);
    }
  } finally {
    await closePlayers(players);
  }
});

test("two-deck: a player declares trump through the UI and the round is playable to the end", async ({ browser }) => {
  const players = await openPlayers(browser, NAMES);
  try {
    await setUpRoom(players, "two-deck");
    // First round: nobody deals until someone shows a 2 (抢庄).
    await expect(players[0]!.page.getByTestId("status-teams")).toContainText("Undecided");
    // Declare with the first legal option any player sees (during dealing or the last call).
    let declared = false;
    for (let attempt = 0; attempt < 200 && !declared; attempt++) {
      for (const p of players) {
        const v = await viewOf(p.page);
        const option = v && getDeclarationOptions(v.hand, v.declaration, v.declareRank, v.rules)[0];
        // Select the card(s), then Declare; this fails only if the window just closed.
        if (option) {
          declared = await declareFromHand(p.page, option).then(
            () => true,
            () => false,
          );
          if (declared) break;
        }
      }
      const phase = (await viewOf(players[0]!.page))?.phase;
      if (phase !== "DEALING_AND_DECLARING" && phase !== "KITTY_TRUMP_REVEAL" && phase !== "TRUMP_FINALIZATION") break;
      if (!declared) await players[0]!.page.waitForTimeout(50);
    }

    // With 8 level cards among 100 dealt, someone can always declare.
    expect(declared).toBe(true);
    await playUntil(players, (v) => v.phase === "PLAYING" || v.phase === "ROUND_SCORING", { seed: "two-deck-setup" });
    const views = await Promise.all(players.map((p) => viewOf(p.page)));
    for (const v of views) {
      expect(v!.trumpSuit).not.toBeNull();
      expect(v!.trump).toEqual(views[0]!.trump);
      expect(v!.declarationHistory.length).toBeGreaterThan(0);
      expect(v!.trump?.source).toBe("declaration");
      // The declarer took the deal; a pair override would have taken it over.
      expect(v!.dealer).toBe(v!.declarationHistory.at(-1)!.seat);
      expect(v!.defendingTeam).toBe(teamOf(v!.dealer));
    }
    // Only the dealer ever sees the 8 buried cards.
    const dealerView = views.find((v) => v!.seat === v!.dealer)!;
    expect(dealerView.buried).toHaveLength(8);
    for (const v of views) if (v!.seat !== v!.dealer) expect(v!.buried).toBeNull();

    await playUntil(players, (v) => v.phase === "ROUND_SCORING" || v.phase === "MATCH_COMPLETE", { seed: "two-deck" });
    for (const p of players) await expect(p.page.getByTestId("round-summary")).toBeVisible();
  } finally {
    await closePlayers(players);
  }
});
