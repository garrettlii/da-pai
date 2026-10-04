import { describe, expect, it } from "vitest";
import {
  applyCommand,
  chooseBotCommand,
  createGame,
  createPlayingState,
  createSeededRng,
  getPlayerView,
  SEAT_NAMES,
  SEATS,
  standardCard,
  type DeckMode,
  type GameCommand,
  type GameState,
  type Seat,
} from "@shengji/game-engine";
import { tutorialTip, type TutorialTip } from "../src/ui/tutorial";

const nameOf = (seat: Seat) => SEAT_NAMES[seat];

function expectReadable(tip: TutorialTip) {
  expect(tip.title).not.toBe("Sheng Ji"); // the fallback means a phase/branch was missed
  for (const text of [tip.title, tip.text, tip.tip ?? ""]) expect(text).not.toMatch(/undefined|null|NaN|\[object/);
}

/** Bots play a match; every seat's tip is checked after every command. */
function playAndCheck(deckMode: DeckMode, seed: string, rounds: number): Set<string> {
  const rng = createSeededRng(seed);
  let state: GameState = createGame({ deckMode, rng });
  const phases = new Set<string>();
  const check = () => {
    for (const seat of SEATS) {
      const tip = tutorialTip(getPlayerView(state, seat), nameOf);
      expectReadable(tip);
      phases.add(state.phase);
    }
  };
  const apply = (command: GameCommand) => {
    const result = applyCommand(state, command, { rng });
    if (!result.ok) return false;
    state = result.state;
    check();
    return true;
  };
  const bots = () => SEATS.some((seat) => {
    const command = chooseBotCommand(getPlayerView(state, seat), rng);
    return command ? apply(command) : false;
  });
  let played = 1;
  check();
  for (let guard = 0; guard < 20_000; guard++) {
    if (state.phase === "DEALING_AND_DECLARING") bots() || apply({ type: "DEAL_CARD" });
    else if (state.phase === "KITTY_TRUMP_REVEAL") bots() || apply({ type: "ADVANCE_KITTY_REVEAL" });
    else if (state.phase === "TRUMP_FINALIZATION") bots() || apply({ type: "FINALIZE_TRUMP" });
    else if (state.phase === "DEALER_BURY" || state.phase === "PLAYING") bots();
    else if (state.phase === "ROUND_SCORING") {
      if (played++ >= rounds) break;
      apply({ type: "START_NEXT_ROUND" });
    } else break;
  }
  return phases;
}

describe("tutorialTip", () => {
  it("gives a readable tip for every seat in every phase of real one- and two-deck rounds", () => {
    const phases = new Set([...playAndCheck("one-deck", "tips-1", 3), ...playAndCheck("two-deck", "tips-2", 2)]);
    expect([...phases]).toEqual(expect.arrayContaining(["DEALING_AND_DECLARING", "DEALER_BURY", "PLAYING", "ROUND_SCORING"]));
  });

  it("urges a player holding a 2 to take the deal during the first-round deal", () => {
    const state = createGame({ deckMode: "one-deck", rng: createSeededRng("x") });
    const view = { ...getPlayerView(state, 0), hand: [standardCard("hearts", "2")] };
    expect(tutorialTip(view, nameOf).title).toMatch(/grab the deal/);
    expect(tutorialTip({ ...view, hand: [standardCard("hearts", "3")] }, nameOf).title).toBe("Dealing");
  });

  it("explains following: void in the led suit, and who is winning the trick", () => {
    const state = createPlayingState({
      deckMode: "one-deck",
      trumpSuit: "spades",
      hands: [
        [standardCard("hearts", "A"), standardCard("hearts", "3")],
        [standardCard("clubs", "4"), standardCard("spades", "9")],
        [standardCard("hearts", "K"), standardCard("hearts", "4")],
        [standardCard("diamonds", "8"), standardCard("diamonds", "9")],
      ],
    });
    const led = applyCommand(state, { type: "PLAY_CARDS", seat: 0, cardIds: [standardCard("hearts", "A").id] });
    if (!led.ok) throw new Error(led.error.code);
    const tip = tutorialTip(getPlayerView(led.state, 1), nameOf);
    expect(tip.text).toMatch(/out of Hearts/);
    expect(tip.tip).toMatch(/North \(opponent\) is winning/);
  });
});
