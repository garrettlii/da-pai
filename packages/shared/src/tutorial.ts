/**
 * Tutorial table setup: a one-deck game for one human (North) against three
 * bots. It runs on the server like any other table; only the deal and the
 * pacing are tuned for learning.
 */
import { createDeck, getRuleSet, shuffle, type Card, type Rng, type Seat } from "@shengji/game-engine";
import { DEFAULT_TIMING, type TableTiming } from "./table.js";

export const TUTORIAL_SEAT: Seat = 0;
export const TUTORIAL_BOT_SEATS: readonly Seat[] = [1, 2, 3];

/** Slower bots and longer windows so there is time to read the coach panel. */
export const TUTORIAL_TIMING: TableTiming = {
  ...DEFAULT_TIMING,
  dealIntervalMs: 150,
  finalizationWindowMs: 12_000,
  botDelayMs: 1100,
  trickPauseMs: 2200,
};

/**
 * A shuffled one-deck deck in which the tutorial player is dealt a 2 (the
 * first-round level card) as their third card, so they can practise 亮主 /
 * taking the deal. Dealing starts at North in the first round.
 */
export function tutorialDeck(rng: Rng): Card[] {
  const deck = shuffle(createDeck(getRuleSet("one-deck").deckCount), rng);
  const target = 2 * 4 + TUTORIAL_SEAT; // North's third card
  const handCards = getRuleSet("one-deck").cardsPerPlayer * 4;
  const isTwo = (c: Card) => c.kind === "standard" && c.rank === "2";
  if (!isTwo(deck[target] as Card)) {
    const from = deck.findIndex((c, i) => isTwo(c) && (i >= handCards || i % 4 !== TUTORIAL_SEAT));
    [deck[target], deck[from]] = [deck[from] as Card, deck[target] as Card];
  }
  return deck;
}
