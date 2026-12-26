import { createSeededRng } from "@shengji/game-engine";
import { createGongzhuGame, getGongzhuView } from "@shengji/game-engine/gongzhu";
import { expect, it } from "vitest";
import { findPending } from "../src/ui/gongzhu.js";

it("hides a played card until the server confirms it, but not when the next round deals it again", () => {
  const view = getGongzhuView(createGongzhuGame({ rng: createSeededRng("pending") }), 0);
  const card = view.hand[0]!;
  const pending = { cardId: card.id, round: 1 };
  expect(findPending(view, pending)).toBe(card);
  expect(findPending({ ...view, hand: view.hand.slice(1) }, pending)).toBeNull();
  expect(findPending({ ...view, roundNumber: 2 }, pending)).toBeNull();
});
