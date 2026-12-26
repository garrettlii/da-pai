/**
 * Four-browser helpers. Each page is a separate browser context (separate
 * localStorage), i.e. a separate player. Players act through the real UI —
 * clicking cards and buttons. To choose *which* legal cards to click, a page
 * reads its own projection (exposed only by development builds) and asks the
 * engine's bot helper, exactly what that player could see on screen.
 */
import { expect, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from "@playwright/test";
import {
  chooseBotCommand,
  createSeededRng,
  getDeclarationOptions,
  type PlayerGameView,
  type Rng,
} from "../packages/game-engine/src/index.js";
import type { GongzhuView } from "../packages/game-engine/src/gongzhu/index.js";
import type { GameKind } from "../packages/shared/src/index.js";

declare global {
  interface Window {
    __SHENGJI_VIEW__?: PlayerGameView | null;
    __GONGZHU_VIEW__?: GongzhuView | null;
  }
}

export interface Player {
  name: string;
  context: BrowserContext;
  page: Page;
}

export async function openPlayers(browser: Browser, names: string[], options?: BrowserContextOptions): Promise<Player[]> {
  return Promise.all(
    names.map(async (name) => {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      page.on("pageerror", (error) => {
        throw new Error(`[${name}] page error: ${error.message}`);
      });
      await page.goto("/");
      return { name, context, page };
    }),
  );
}

export async function closePlayers(players: Player[]): Promise<void> {
  await Promise.all(players.map((p) => p.context.close()));
}

export async function createRoom(player: Player): Promise<string> {
  await player.page.getByTestId("name-input").fill(player.name);
  await player.page.getByTestId("create-room").click();
  const code = (await player.page.getByTestId("room-code").textContent())?.trim() ?? "";
  expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  return code;
}

/** The host picks the game in the lobby. */
export async function chooseGame(host: Player, game: GameKind): Promise<void> {
  const option = host.page.getByTestId(`game-${game}`);
  await host.page.locator("label", { has: option }).click(); // the radio itself is visually hidden
  await expect(option).toBeChecked();
}

export async function joinRoom(player: Player, code: string): Promise<void> {
  await player.page.getByTestId("name-input").fill(player.name);
  await player.page.getByTestId("code-input").fill(code);
  await player.page.getByTestId("join-room").click();
  // Rejoining a started match goes straight to the table.
  await expect(player.page.getByTestId("lobby").or(player.page.getByTestId("your-seat-plaque"))).toBeVisible();
}

export async function viewOf(page: Page): Promise<PlayerGameView | null> {
  return page.evaluate(() => window.__SHENGJI_VIEW__ ?? null);
}

/**
 * Makes the hand selection exactly `cardIds`. A rejected play (e.g. a failed throw) leaves its cards selected, and a
 * click can land on a neighbour if the fan moves under the pointer, so re-check and correct until it matches.
 */
async function clickCards(page: Page, cardIds: string[]): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const pressed = await page.locator('[data-card-id][aria-pressed="true"]').evaluateAll((els) => els.map((el) => el.getAttribute("data-card-id")!));
    const toggle = [...pressed.filter((id) => !cardIds.includes(id)), ...cardIds.filter((id) => !pressed.includes(id))];
    if (toggle.length === 0) return;
    for (const id of toggle) await clickHandCard(page, id);
  }
  for (const id of cardIds) await expect(page.locator(`[data-card-id="${id}"]`)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-card-id][aria-pressed="true"]')).toHaveCount(cardIds.length);
}

/** Clicks a button that disappears when its window closes; false if it went away first. */
async function clickIfOpen(page: Page, testId: string): Promise<boolean> {
  return page.getByTestId(testId).click({ timeout: 2000 }).then(
    () => true,
    () => false,
  );
}

/**
 * Performs one legal action for this player through the UI if they have one.
 * Returns true if something was done.
 */
export async function act(player: Player, rng: Rng): Promise<boolean> {
  const { page } = player;
  const view = await viewOf(page);
  if (!view) return false;

  if (view.phase === "ROUND_SCORING") {
    const button = page.getByTestId("continue-round");
    if (!view.roundResult || !(await button.isVisible()) || (await button.isDisabled())) return false;
    await button.click();
    return true;
  }

  const command = chooseBotCommand(view, rng, { declareChance: 0, throwChance: 0.25 });
  if (!command) return false;
  switch (command.type) {
    case "BURY_CARDS":
      await clickCards(page, command.cardIds);
      await expect(page.getByTestId("bury-count")).toHaveText(`${command.cardIds.length} / ${view.rules.kittySize} selected`);
      await page.getByTestId("bury-button").click();
      break;
    case "PLAY_CARDS":
      await clickCards(page, command.cardIds);
      // Enter plays the selection (the Play button does the same).
      await page.keyboard.press("Enter");
      break;
    case "PASS_DECLARATION":
      if (!(await clickIfOpen(page, "pass-declaration"))) return false;
      break;
    case "REVOLT":
      if (!(await clickIfOpen(page, "revolt-button"))) return false;
      break;
    case "DECLARE_TRUMP": {
      // Only offered by the bot policy in the first-round last call (抢庄), where passing would redeal.
      const wanted = [...command.cardIds].sort().join();
      const option = getDeclarationOptions(view.hand, view.declaration, view.declareRank, view.rules).find(
        (o) => o.cards.map((c) => c.id).sort().join() === wanted,
      );
      if (!option) return false;
      try {
        await declareFromHand(page, option);
      } catch {
        return false; // the window closed (redeal) while clicking; try again on the next pass
      }
      break;
    }
  }
  if (command.type === "DECLARE_TRUMP" || command.type === "PASS_DECLARATION" || command.type === "REVOLT") {
    // Declarations race in real time (抢庄): another player may have got there first.
    await page.waitForFunction((rev) => (window.__SHENGJI_VIEW__?.revision ?? rev) > rev, view.revision, { timeout: 5_000 }).catch(() => {});
    return true;
  }
  // The authoritative server must accept it: the revision advances and no error is shown.
  await page.waitForFunction((rev) => (window.__SHENGJI_VIEW__?.revision ?? rev) > rev, view.revision, { timeout: 15_000 });
  await expect(page.getByTestId("error")).toHaveCount(0);
  return true;
}

/** Drives all players through the UI until `done` holds for every page. */
export async function playUntil(
  players: Player[],
  done: (view: PlayerGameView) => boolean,
  options: { seed?: string; onStep?: (step: number) => Promise<void>; timeoutMs?: number } = {},
): Promise<void> {
  const rng = createSeededRng(options.seed ?? "e2e");
  const deadline = Date.now() + (options.timeoutMs ?? 240_000);
  let step = 0;
  for (;;) {
    const views = await Promise.all(players.map((p) => viewOf(p.page)));
    if (views.every((v) => v && done(v))) return;
    if (Date.now() > deadline) throw new Error(`playUntil timed out; phases: ${views.map((v) => v?.phase).join(", ")}`);
    let acted = false;
    for (const player of players) {
      if (await act(player, rng)) {
        acted = true;
        step++;
        await options.onStep?.(step);
      }
    }
    if (!acted) await players[0]!.page.waitForTimeout(100);
  }
}

/** Declare the way a player does: select the level card(s) in the hand, then press the action-bar Declare button. */
export async function declareFromHand(page: Page, option: { kind: string; suit: string; cards: readonly { id: string }[] }): Promise<void> {
  for (const card of option.cards) await clickHandCard(page, card.id, 2000);
  await page.getByTestId(`declare-${option.kind}-${option.suit}`).click({ timeout: 2000 });
}

/**
 * Click a hand card the way a player does: somewhere it is actually showing. The fan overlaps, rotates and arches
 * cards, so a fixed point (even the centre) can sit under a neighbour. Park the mouse first: a hovered card is raised
 * (hover:z-40) over its neighbours.
 */
export async function clickHandCard(page: Page, id: string, timeout = 20_000): Promise<void> {
  const card = page.locator(`[data-card-id="${id}"]`);
  const deadline = Date.now() + timeout;
  for (;;) {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(200); // let the un-hovered card's 150ms lift/ripple transition settle before measuring
    await expect(card).toBeVisible({ timeout: Math.max(1, deadline - Date.now()) });
    // Viewport coordinates: Playwright's `position` is relative to the (rotated) element's own corner, not its bounding box.
    const point = await card.evaluate((el) => {
      const r = el.getBoundingClientRect();
      for (let y = r.top + 6; y < r.bottom - 4; y += 6) {
        for (let x = r.left + 4; x < r.right - 4; x += 4) {
          const hit = document.elementFromPoint(x, y);
          if (hit && el.contains(hit)) return { x, y, pressed: el.getAttribute("aria-pressed") };
        }
      }
      return null;
    });
    if (point) {
      await page.mouse.click(point.x, point.y);
      // A click toggles selection; if it didn't, the fan re-laid out (kitty picked up, cards dealt) under the pointer: re-measure.
      const toggled = await expect(card)
        .not.toHaveAttribute("aria-pressed", point.pressed ?? "", { timeout: 1_000 })
        .then(() => true, () => false);
      if (toggled) return;
    }
    if (Date.now() >= deadline) throw new Error(`clickHandCard: could not click ${id}`);
  }
}
