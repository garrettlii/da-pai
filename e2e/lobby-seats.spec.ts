/**
 * Lobby seat choice, host-added bots, bot stand-ins for disconnected players,
 * and rejoining a started match under the same name. Rooms work alike for both games.
 */
import { expect, test } from "@playwright/test";
import { chooseGame, closePlayers, createRoom, joinRoom, openPlayers } from "./helpers.js";

const SHOTS = process.env.SHENGJI_SHOTS_DIR;

for (const [game, title] of [["sheng-ji", "Sheng Ji"], ["gong-zhu", "Gong Zhu"]] as const) test(`${title}: players pick seats, the host fills the rest with bots, and a dropped player rejoins by name`, async ({ browser }) => {
  const players = await openPlayers(browser, ["Host", "Pat"]);
  const [host, pat] = players as [(typeof players)[0], (typeof players)[0]];
  try {
    const code = await createRoom(host);
    await joinRoom(pat, code);
    await chooseGame(host, game);
    await expect(pat.page.getByTestId(`game-${game}`)).toBeChecked();
    // Pat lands in East but moves to South, opposite the host.
    await expect(pat.page.getByTestId("lobby-seat-1")).toContainText("Pat");
    await pat.page.getByTestId("sit-2").click();
    await expect(host.page.getByTestId("lobby-seat-2")).toContainText("Pat");
    await expect(host.page.getByTestId("lobby-seat-1")).toContainText(/Open seat/);
    // Non-hosts get no bot controls.
    await expect(pat.page.getByTestId("toggle-bot-1")).toHaveCount(0);

    await host.page.getByTestId("toggle-bot-1").click();
    await expect(host.page.getByTestId("start-game")).toBeDisabled();
    await host.page.getByTestId("toggle-bot-3").click();
    await expect(pat.page.getByTestId("lobby-seat-3")).toContainText("Bot");
    if (SHOTS) await host.page.screenshot({ path: `${SHOTS}/lobby-host.png` });
    await host.page.getByTestId("start-game").click();
    await expect(pat.page.getByTestId("seat-0")).toBeVisible();

    // Pat drops out: a bot stands in, shown at the host's table.
    await pat.context.close();
    await expect(host.page.getByTestId("seat-2")).toHaveAttribute("aria-label", /disconnected/);
    if (game === "sheng-ji") await expect(host.page.getByTestId("seat-2")).toContainText("bot playing");
    if (SHOTS) await host.page.screenshot({ path: `${SHOTS}/table-standin.png` });

    // Pat comes back from a fresh browser and joins with the same name (different case).
    const [back] = await openPlayers(browser, ["pat"]);
    players.push(back!);
    await joinRoom(back!, code);
    await expect(back!.page.getByTestId("seat-0")).toBeVisible();
    await expect(host.page.getByTestId("seat-2")).not.toHaveAttribute("aria-label", /disconnected/);
    await expect(host.page.getByTestId("seat-2")).toContainText("Pat");
  } finally {
    await closePlayers(players.filter((p) => p !== pat));
  }
});
