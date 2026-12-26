/**
 * Gong Zhu through the real UI: four phones play a full round by touch, and a
 * desktop table ends the game and starts Sheng Ji from the same room.
 */
import { devices, expect, test, type Page } from "@playwright/test";
import { chooseGongzhuCard, legalCards, scorePile, scoringPiles, type GongzhuView } from "../packages/game-engine/src/gongzhu/index.js";
import { sortGongzhuHand } from "../apps/web/src/ui/gongzhu.js";
import { cardText } from "../apps/web/src/ui/labels.js";
import { chooseGame, closePlayers, createRoom, joinRoom, openPlayers, type Player } from "./helpers.js";

const { defaultBrowserType: _, ...PHONE } = devices["iPhone 13"];

const viewOf = (page: Page): Promise<GongzhuView | null> => page.evaluate(() => window.__GONGZHU_VIEW__ ?? null);
const viewsOf = (players: Player[]) => Promise.all(players.map(async (p) => (await viewOf(p.page))!));

/** A point on the strip of the card that shows left of its neighbour. */
async function pointOn(page: Page, cardId: string): Promise<{ x: number; y: number }> {
  return page.locator(`[data-card-id="${cardId}"]`).evaluate((el: HTMLElement) => {
    const hand = el.offsetParent!.getBoundingClientRect();
    return { x: hand.left + el.offsetLeft + 8, y: hand.top + el.offsetTop + 70 };
  });
}

type Way = "tap" | "button" | "flick";

/** Raises the card the way a person does, then plays it, and waits for the server to accept it. */
async function playCard(page: Page, view: GongzhuView, cardId: string, way: Way, touch: boolean): Promise<void> {
  await expect(page.getByTestId("play-button")).toBeVisible(); // the last trick has been cleared away
  const card = page.locator(`[data-card-id="${cardId}"]`);
  const { x, y } = await pointOn(page, cardId);
  const press = () => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  if (way === "flick") {
    const cdp = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", dy = 0) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: y - dy }] });
    await send("touchStart");
    for (let dy = 20; dy <= 120; dy += 20) await send("touchMove", dy);
    await send("touchEnd");
    await cdp.detach();
  } else {
    // The only legal card raises itself.
    if ((await card.getAttribute("aria-pressed")) !== "true") await press();
    await expect(card).toHaveAttribute("aria-pressed", "true");
    if (way === "tap") await press();
    else await page.getByTestId("play-button").click();
  }
  await page.waitForFunction((rev) => (window.__GONGZHU_VIEW__?.revision ?? rev) > rev, view.revision, { timeout: 15_000 });
  await expect(card).toHaveCount(0);
  await expect(page.locator('[data-testid="prompt"][role="alert"]')).toHaveCount(0);
}

/** Plays every human turn until the round ends. */
async function playRound(players: Player[], ways: Way[], touch: boolean, beforeTurn?: (views: GongzhuView[]) => Promise<void>): Promise<void> {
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
    await playCard(players[i]!.page, views[i]!, chooseGongzhuCard(views[i]!).id, ways[turn++ % ways.length]!, touch);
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
    await playRound(players, ["tap", "flick", "button"], true, async (views) => {
      const { page } = players.find((_, i) => views[i]!.turn === views[i]!.seat)!;
      const view = views.find((v) => v.turn === v.seat)!;
      if (!refused) {
        // The first player who must follow suit taps a card of another suit: it stays in the hand, with the reason.
        const legal = legalCards(view.hand, view.currentTrick[0]?.card.suit ?? null);
        const illegal = view.hand.find((c) => !legal.includes(c));
        if (illegal) {
          refused = true;
          await expect(page.getByTestId("play-button")).toBeVisible();
          const { x, y } = await pointOn(page, illegal.id);
          await page.touchscreen.tap(x, y);
          await expect(page.getByTestId("prompt")).toContainText("You still have");
          await expect(page.locator(`[data-card-id="${illegal.id}"]`)).toHaveCount(1);
          expect((await viewOf(page))!.revision).toBe(view.revision);
          await expect(page.locator('[data-testid="prompt"][role="alert"]')).toHaveCount(0);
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
        const shown = score > 0 ? `+${score}` : score < 0 ? `−${-score}` : "0";
        await expect(p.page.getByTestId(`summary-${seat}`)).toContainText(`${shown} this round`);
      }
      // Taken scoring cards are face up: every player can see exactly which ones each seat holds.
      for (const [seat, pile] of piles.entries()) {
        const label = await p.page.getByTestId(seat === i ? "your-seat-plaque" : `seat-${seat}`).getAttribute("aria-label");
        for (const c of pile) expect(label).toContain(cardText(c));
        const hearts = sortGongzhuHand(pile.filter((c) => c.suit === "hearts"));
        await expect(p.page.getByTestId(`hearts-${seat}`)).toHaveText(hearts.length > 0 ? `♥${hearts.map((c) => c.rank).join("")}` : "");
      }
      // The button must be on screen without scrolling.
      await expect(p.page.getByTestId("continue-round")).toBeInViewport({ ratio: 1 });
    }

    // The next deal waits for everyone.
    for (const p of players.slice(0, 3)) await p.page.getByTestId("continue-round").tap();
    await expect(host.page.getByTestId("round-summary")).toContainText("Waiting for Dan");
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
    await playRound(players, ["tap", "button"], false);

    for (const p of players) await expect(p.page.getByTestId("round-summary")).toBeVisible();
    await expect(pat.page.getByTestId("end-game")).toHaveCount(0); // host only
    await host.page.getByTestId("end-game").click();
    await expect(host.page.getByTestId("end-game")).toContainText("Clear totals"); // asks first
    await host.page.getByTestId("end-game").click();
    for (const p of players) await expect(p.page.getByTestId("lobby")).toBeVisible();

    await chooseGame(host, "sheng-ji");
    await host.page.getByTestId("start-game").click();
    for (const p of players) await expect(p.page.getByTestId("status-bar")).toBeVisible();
  } finally {
    await closePlayers(players);
  }
});
