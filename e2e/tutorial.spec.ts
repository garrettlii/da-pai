import { expect, test } from "@playwright/test";
import { getEffectiveSuit } from "../packages/game-engine/src/index.js";
import { closePlayers, openPlayers, playUntil, viewOf } from "./helpers.js";

test("tutorial: select-and-declare deal steal, coach tips, a rejected play jitters, Enter plays", async ({ browser }) => {
  const players = await openPlayers(browser, ["Learner"]);
  const page = players[0]!.page;
  try {
    // No name needed to start.
    await page.getByTestId("start-tutorial").click();
    await expect(page.getByTestId("coach")).toBeVisible();

    // The tutorial deals the player a 2 early; selecting it and pressing Declare shows it and takes the deal.
    await expect.poll(async () => (await viewOf(page))?.hand.some((c) => c.kind === "standard" && c.rank === "2")).toBe(true);
    const two = (await viewOf(page))!.hand.find((c) => c.kind === "standard" && c.rank === "2")!;
    await page.locator(`[data-card-id="${two.id}"]`).click();
    await page.locator('[data-testid^="declare-single-"]').click();
    await expect.poll(async () => (await viewOf(page))?.declaration?.seat).toBe(0);
    expect((await viewOf(page))!.dealer).toBe(0);

    // Burying: the coach can pick 6 cards; Enter buries them.
    await expect(page.getByTestId("coach-title")).toContainText("Bury 6 cards");
    await page.getByTestId("coach-suggest").click();
    await expect(page.getByTestId("bury-count")).toHaveText("6 / 6 selected");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("coach-title")).toContainText("Your lead");

    // An illegal lead (two cards of different suits) is rejected: the cards shake and gray out, and stay selected.
    const view = (await viewOf(page))!;
    const ctx = { levelRank: view.levelRank, trumpSuit: view.trumpSuit };
    const first = view.hand[0]!;
    const second = view.hand.find((c) => getEffectiveSuit(c, ctx) !== getEffectiveSuit(first, ctx))!;
    for (const card of [first, second]) {
      await page.mouse.move(0, 0); // a hovered card is raised over its neighbours
      await page.locator(`[data-card-id="${card.id}"]`).click();
    }
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("error")).toBeVisible();
    await expect(page.locator("[data-rejected]")).toHaveCount(2);
    await expect(page.locator(".card-reject")).toHaveCount(2);
    for (const card of [first, second]) await expect(page.locator(`[data-card-id="${card.id}"]`)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-rejected]")).toHaveCount(0, { timeout: 2_000 });
    expect((await viewOf(page))!.revision).toBe(view.revision);

    // "Suggest a move" selects a legal play; Enter plays it.
    await page.getByTestId("coach-suggest").click();
    await expect(page.locator('[data-card-id][aria-pressed="true"]')).toHaveCount(1); // one deck: a single
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await viewOf(page))!.revision).toBeGreaterThan(view.revision);
    await expect(page.getByTestId("error")).toHaveCount(0);

    // Bots play their seats on the server; the player finishes the round through the UI.
    await playUntil(players, (v) => v.phase === "ROUND_SCORING" || v.phase === "MATCH_COMPLETE", { seed: "tutorial" });
    await expect(page.getByTestId("coach-title")).toContainText(/Round over|Match over/);
    await page.getByTestId("continue-round").click();
    await expect.poll(async () => (await viewOf(page))?.roundNumber).toBe(2);

    // Leaving ends the tutorial.
    await page.getByTestId("exit-tutorial").click();
    await expect(page.getByTestId("start-tutorial")).toBeVisible();
  } finally {
    await closePlayers(players);
  }
});
