/**
 * Gong Zhu through the real UI: four phones play a full round by touch, and a
 * desktop table ends the game and starts Sheng Ji from the same room.
 */
import { devices, expect, test, type Page } from "@playwright/test";
import { chooseGongzhuCard, legalCards, scorePile, scoringPiles, type GongzhuView } from "../packages/game-engine/src/gongzhu/index.js";
import { signed, sortGongzhuHand } from "../apps/web/src/ui/gongzhu.js";
import { cardText } from "../apps/web/src/ui/labels.js";
import { chooseGame, clickHandCard, closePlayers, createRoom, joinRoom, openPlayers, type Player } from "./helpers.js";

const { defaultBrowserType: _, ...PHONE } = devices["iPhone 13"];

const viewOf = (page: Page): Promise<GongzhuView | null> => page.evaluate(() => window.__GONGZHU_VIEW__ ?? null);
const viewsOf = (players: Player[]) => Promise.all(players.map(async (p) => (await viewOf(p.page))!));

/** Raises or lowers a card: a tap on the strip that shows left of its neighbour, or a click for the mouse. */
async function press(page: Page, cardId: string, touch: boolean): Promise<void> {
  if (touch) await page.locator(`[data-card-id="${cardId}"]`).tap({ position: { x: 8, y: 60 } });
  else await clickHandCard(page, cardId);
}

/** Selects the card, plays it with the button or Enter, and waits for the server to accept it. */
async function playCard(page: Page, view: GongzhuView, cardId: string, touch: boolean): Promise<void> {
  const card = page.locator(`[data-card-id="${cardId}"]`);
  await press(page, cardId, touch);
  await expect(card).toHaveAttribute("aria-pressed", "true");
  if (touch) await page.getByTestId("play-button").tap();
  else await page.keyboard.press("Enter");
  await page.waitForFunction((rev) => (window.__GONGZHU_VIEW__?.revision ?? rev) > rev, view.revision, { timeout: 15_000 });
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId("error")).toHaveCount(0);
}

/** Plays every human turn until the round ends. */
async function playRound(players: Player[], touch: boolean, beforeTurn?: (views: GongzhuView[]) => Promise<void>): Promise<void> {
  const deadline = Date.now() + 200_000;
  for (let turn = 0; ; ) {
    const views = await viewsOf(players);
    if (views.every((v) => v.phase === "ROUND_OVER")) return;
    if (Date.now() > deadline) throw new Error(`round timed out after ${turn} turns`);
    const i = views.findIndex((v) => v.phase === "PLAYING" && v.turn === v.seat);
    // Pages hear about a play at slightly different times; act only once they agree.
    if (i < 0 || views.some((v) => v.revision !== views[i]!.revision)) {
      await players[0]!.page.waitForTimeout(50);
      continue;
    }
    await beforeTurn?.(views);
    await playCard(players[i]!.page, views[i]!, chooseGongzhuCard(views[i]!).id, touch);
    turn++;
  }
}

test("Gong Zhu: four phones play a full round by touch, one reconnects, and the pig taker leads round 2", async ({ browser }) => {
  const players = await openPlayers(browser, ["Alice", "Bob", "Carol", "Dan"], PHONE);
  const [host, ...guests] = players as [Player, ...Player[]];
  try {
    const code = await createRoom(host);
    for (const guest of guests) await joinRoom(guest, code);
    await expect(guests[0]!.page.getByTestId("game-gong-zhu")).toBeDisabled(); // only the host chooses
    await chooseGame(host, "gong-zhu");
    for (const p of players) {
      await expect(p.page.getByTestId("game-gong-zhu")).toBeChecked();
      await expect(p.page.getByTestId("mode-one-deck")).toHaveCount(0); // no deck choice in Gong Zhu
    }
    await host.page.getByTestId("start-game").click();
    for (const p of players) await expect(p.page.locator('[data-testid="hand"] button')).toHaveCount(13);

    // Everyone holds 13 different cards, sees only their own, and the 2♠ holder leads.
    const dealt = await viewsOf(players);
    expect(new Set(dealt.flatMap((v) => v.hand.map((c) => c.id))).size).toBe(52);
    for (const v of dealt) {
      expect(v).not.toHaveProperty("hands");
      expect(v.handCounts).toEqual([13, 13, 13, 13]);
      expect(v.turn).toBe(dealt.find((o) => o.hand.some((c) => c.suit === "spades" && c.rank === "2"))!.seat);
    }

    let refused = false;
    let reconnected = false;
    await playRound(players, true, async (views) => {
      const { page } = players.find((_, i) => views[i]!.turn === views[i]!.seat)!;
      const view = views.find((v) => v.turn === v.seat)!;
      if (!refused) {
        // The first player who must follow suit tries another suit: it stays in the hand, with the reason.
        const legal = legalCards(view.hand, view.currentTrick[0]?.card.suit ?? null);
        const illegal = view.hand.find((c) => !legal.includes(c));
        if (illegal) {
          refused = true;
          const card = page.locator(`[data-card-id="${illegal.id}"]`);
          await press(page, illegal.id, true);
          await expect(card).toHaveAttribute("aria-pressed", "true");
          await page.getByTestId("play-button").tap();
          await expect(page.getByTestId("error")).toBeVisible();
          await expect(card).toHaveCount(1);
          // Tapping a raised card puts it back; it never plays it.
          await press(page, illegal.id, true);
          await expect(card).toHaveAttribute("aria-pressed", "false");
          await expect(page.getByTestId("play-button")).toBeDisabled();
          expect((await viewOf(page))!.revision).toBe(view.revision);
        }
      }
      if (!reconnected && view.completedTricks.length >= 3 && view.turn !== 2) {
        // Carol's tab dies between her turns and comes back with the same cards.
        reconnected = true;
        const carol = players[2]!;
        const before = views[2]!.hand.map((c) => c.id).sort();
        await carol.page.close();
        await expect(host.page.getByTestId("seat-2")).toHaveAttribute("aria-label", /disconnected/);
        carol.page = await carol.context.newPage();
        await carol.page.goto("/");
        await carol.page.waitForFunction(() => !!window.__GONGZHU_VIEW__);
        expect((await viewOf(carol.page))!.hand.map((c) => c.id).sort()).toEqual(before);
        await expect(host.page.getByTestId("seat-2")).not.toHaveAttribute("aria-label", /disconnected/);
      }
    });
    expect(refused).toBe(true);
    expect(reconnected).toBe(true);

    // Every phone shows the same scores, and they match the cards taken.
    const over = await viewsOf(players);
    const piles = scoringPiles(over[0]!.completedTricks);
    const scores = piles.map((pile) => scorePile(pile).total);
    for (const [i, p] of players.entries()) {
      expect(over[i]!.totals).toEqual(scores);
      await expect(p.page.getByTestId("round-summary")).toBeVisible();
      for (const [seat, score] of scores.entries()) {
        // Totals equal the round score after one round, so the row shows it twice.
        await expect(p.page.getByTestId(`summary-${seat}`).locator("td")).toHaveText([signed(score), signed(score)]);
      }
      // Taken scoring cards are face up: every player sees exactly which ones each seat holds.
      for (const [seat, pile] of piles.entries()) {
        const labels = await p.page.getByTestId(`taken-${seat}`).getByRole("img").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
        expect(labels).toEqual(sortGongzhuHand(pile).map((c) => cardText(c)));
      }
      // The button must be on screen without scrolling.
      await expect(p.page.getByTestId("continue-round")).toBeInViewport({ ratio: 1 });
    }

    // The next deal waits for everyone.
    for (const p of players.slice(0, 3)) await p.page.getByTestId("continue-round").tap();
    await expect(host.page.getByTestId("round-summary")).toContainText("Waiting for: Dan");
    expect((await viewOf(host.page))!.roundNumber).toBe(1);
    await players[3]!.page.getByTestId("continue-round").tap();
    const pigTaker = piles.findIndex((pile) => scorePile(pile).pig);
    for (const p of players) {
      await expect(p.page.locator('[data-testid="hand"] button')).toHaveCount(13);
      const v = (await viewOf(p.page))!;
      expect([v.roundNumber, v.firstLeader, v.totals]).toEqual([2, pigTaker, scores]);
    }
  } finally {
    await closePlayers(players);
  }
});

test("Gong Zhu: on desktop the host ends the game and starts Sheng Ji in the same room", async ({ browser }) => {
  const players = await openPlayers(browser, ["Host", "Pat"]);
  const [host, pat] = players as [Player, Player];
  try {
    await joinRoom(pat, await createRoom(host));
    await chooseGame(host, "gong-zhu");
    for (const seat of [2, 3]) await host.page.getByTestId(`toggle-bot-${seat}`).click();
    await host.page.getByTestId("start-game").click();
    for (const p of players) await expect(p.page.getByTestId("gongzhu-screen")).toBeVisible();
    await expect.poll(async () => (await viewsOf(players)).every(Boolean)).toBe(true);
    await playRound(players, false);

    for (const p of players) await expect(p.page.getByTestId("round-summary")).toBeVisible();
    await expect(pat.page.getByTestId("end-game")).toHaveCount(0); // host only
    await host.page.getByTestId("end-game").click();
    await expect(host.page.getByTestId("round-summary")).toContainText("clears the totals"); // asks first
    await host.page.getByTestId("end-game").click();
    for (const p of players) await expect(p.page.getByTestId("lobby")).toBeVisible();

    await chooseGame(host, "sheng-ji");
    await host.page.getByTestId("start-game").click();
    for (const p of players) await expect(p.page.getByTestId("status-bar")).toBeVisible();
  } finally {
    await closePlayers(players);
  }
});
