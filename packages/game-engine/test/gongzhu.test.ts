import { describe, expect, it } from "vitest";
import { createSeededRng, parseCards, SEATS, type Seat, type StandardCard } from "../src/index.js";
import {
  applyGongzhuCommand,
  chooseGongzhuCard,
  createGongzhuDeck,
  createGongzhuGame,
  getGongzhuView,
  legalCards,
  scorePile,
  winningPlay,
  type GongzhuState,
} from "../src/gongzhu/index.js";

const cards = (text: string) => parseCards(text) as StandardCard[];
const total = (text: string) => scorePile(cards(text)).total;
const ALL_HEARTS = "2H 3H 4H 5H 6H 7H 8H 9H 10H JH QH KH AH";
const rng = createSeededRng("gongzhu");

/** Builds a deal where each seat holds exactly the given cards. */
function deal(hands: [string, string, string, string]): StandardCard[] {
  const parsed = hands.map(cards);
  return parsed[0]!.flatMap((_, i) => parsed.map((h) => h[i]!));
}

function play(state: GongzhuState, ...moves: [Seat, string][]): GongzhuState {
  for (const [seat, card] of moves) {
    const result = applyGongzhuCommand(state, { type: "PLAY_CARD", seat, cardId: cards(card)[0]!.id }, { rng });
    if (!result.ok) throw new Error(`${seat} ${card}: ${result.error.message}`);
    state = result.state;
  }
  return state;
}

function finishRound(state: GongzhuState, choose: (s: GongzhuState, seat: Seat) => StandardCard): GongzhuState {
  while (state.phase === "PLAYING") {
    const seat = state.turn!;
    const result = applyGongzhuCommand(state, { type: "PLAY_CARD", seat, cardId: choose(state, seat).id }, { rng });
    if (!result.ok) throw new Error(result.error.message);
    state = result.state;
  }
  return state;
}

const bot = (s: GongzhuState, seat: Seat) => chooseGongzhuCard(getGongzhuView(s, seat));

describe("Gong Zhu scoring", () => {
  it.each([
    ["", 0],
    ["QS", 100],
    ["JD", -100],
    ["AH KH QH JH", 140],
    ["5H 6H 7H 8H 9H 10H", 60],
    ["2H 3H 4H", 0],
    ["AS KS QC JC 10S 10D", 0],
    ["10C", -50],
    ["10C 2H 3H 4H", -50],
    ["10C 5H", 20],
    ["10C QS", 200],
    ["10C JD", -200],
    ["QS JD", 0],
    ["10C QS JD", 0],
    [ALL_HEARTS, -200],
    [ALL_HEARTS.replace("2H ", ""), 200],
    [`${ALL_HEARTS} QS`, -100],
    [`${ALL_HEARTS} QS JD`, -200],
    [`${ALL_HEARTS} 10C`, -400],
    [`${ALL_HEARTS} QS JD 10C`, -400],
  ])("%s scores %i", (pile, expected) => expect(total(pile)).toBe(expected));
});

describe("Gong Zhu play", () => {
  it("deals 13 cards each, no jokers, and gives the 2♠ holder the first lead", () => {
    const state = createGongzhuGame({ rng });
    expect(createGongzhuDeck()).toHaveLength(52);
    expect(state.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(state.hands.flat().map((c) => c.id)).size).toBe(52);
    expect(state.hands[state.turn!]!.some((c) => c.suit === "spades" && c.rank === "2")).toBe(true);
  });

  it("requires following suit only while the hand can", () => {
    expect(legalCards(cards("3D 9D KH QS"), "diamonds")).toEqual(cards("3D 9D"));
    expect(legalCards(cards("KH QS"), "diamonds")).toEqual(cards("KH QS"));
    expect(legalCards(cards("KH QS"), null)).toEqual(cards("KH QS"));
  });

  it("never lets an off-suit card win", () => {
    const plays = cards("3D KH AS QS").map((card, seat) => ({ seat: seat as Seat, card }));
    expect(winningPlay(plays)?.seat).toBe(0);
  });

  it("plays a round: rejects bad moves, dumps the pig, scores, and lets the pig taker lead next", () => {
    const start = createGongzhuGame({ rng, deck: deal(["2S 3D", "AS 4D", "5S KH", "6S QS"]) });
    expect(start.turn).toBe(0);
    const reject = (s: GongzhuState, seat: Seat, card: string) => applyGongzhuCommand(s, { type: "PLAY_CARD", seat, cardId: cards(card)[0]!.id }, { rng });
    expect(reject(start, 1, "AS")).toMatchObject({ ok: false, error: { code: "NOT_YOUR_TURN" } });
    expect(reject(start, 0, "AS")).toMatchObject({ ok: false, error: { code: "CARD_NOT_IN_HAND" } });
    const led = play(start, [0, "2S"]);
    expect(reject(led, 1, "4D")).toMatchObject({ ok: false, error: { code: "MUST_FOLLOW_SUIT" } });
    expect(applyGongzhuCommand(led, { type: "START_NEXT_ROUND" }, { rng })).toMatchObject({ ok: false, error: { code: "WRONG_PHASE" } });

    // West's ace catches the first trick; then its diamond collects the king of hearts and the pig.
    const over = play(led, [1, "AS"], [2, "5S"], [3, "6S"], [1, "4D"], [2, "KH"], [3, "QS"], [0, "3D"]);
    expect(over).toMatchObject({ phase: "ROUND_OVER", turn: null, totals: [0, 140, 0, 0], history: [[0, 140, 0, 0]] });
    expect(reject(over, 1, "4D")).toMatchObject({ ok: false, error: { code: "WRONG_PHASE" } });

    const next = applyGongzhuCommand(over, { type: "START_NEXT_ROUND" }, { rng });
    if (!next.ok) throw new Error("next round");
    expect(next.state).toMatchObject({ roundNumber: 2, phase: "PLAYING", turn: 1, firstLeader: 1, totals: [0, 140, 0, 0] });
    expect(next.state.hands.every((h) => h.length === 13)).toBe(true);
  });

  it("never puts another player's cards in a view", () => {
    const state = finishTricks(createGongzhuGame({ rng }), 5);
    for (const seat of SEATS) {
      const json = JSON.stringify(getGongzhuView(state, seat));
      for (const other of SEATS) if (other !== seat) for (const c of state.hands[other]!) expect(json).not.toContain(`"${c.id}"`);
    }
  });
});

function finishTricks(state: GongzhuState, count: number): GongzhuState {
  while (state.completedTricks.length < count) {
    const result = applyGongzhuCommand(state, { type: "PLAY_CARD", seat: state.turn!, cardId: bot(state, state.turn!).id }, { rng });
    if (!result.ok) throw new Error(result.error.message);
    state = result.state;
  }
  return state;
}

describe("Gong Zhu bot", () => {
  const choose = (hands: [string, string, string, string], ...moves: [Seat, string][]) => {
    const state = play(createGongzhuGame({ rng, deck: deal(hands) }), ...moves);
    const c = bot(state, state.turn!);
    return `${c.rank}${c.suit[0]!.toUpperCase()}`;
  };

  it("drops the pig under an ace and on a trick it cannot follow", () => {
    expect(choose(["2S AS", "9D QS", "3S 5C", "4S 6C"], [0, "AS"])).toBe("QS");
    expect(choose(["2S 9D", "KH QS", "3S 5C", "4S 6C"], [0, "9D"])).toBe("QS");
  });

  it("takes the sheep when it plays last", () => {
    expect(choose(["2S 9D", "4C JD", "3S 5D", "3D AD"], [0, "9D"], [1, "JD"], [2, "5D"])).toBe("AD");
  });

  it("beats random players by a wide margin over many rounds", () => {
    const totals = [0, 0, 0, 0];
    const rounds = 200;
    for (let i = 0; i < rounds; i++) {
      const seat = (i % 4) as Seat;
      const end = finishRound(createGongzhuGame({ rng: createSeededRng(`round-${i}`) }), (s, turn) => {
        if (turn === seat) return bot(s, turn);
        const legal = legalCards(s.hands[turn]!, s.currentTrick[0]?.card.suit ?? null);
        return legal[rng.nextInt(legal.length)]!;
      });
      expect(end.completedTricks).toHaveLength(13);
      SEATS.forEach((s) => (totals[(s - seat + 4) % 4]! += end.totals[s]!));
    }
    const [mine, ...others] = totals.map((t) => t / rounds) as [number, number, number, number];
    expect(mine).toBeLessThan(Math.min(...others) - 40);
  });

  it("takes a heart to break up another player's sweep, but not otherwise", () => {
    const trick = (text: string, winner: Seat) => ({ plays: cards(text).map((card, i) => ({ seat: i as Seat, card })), winner });
    const start = { ...getGongzhuView(createGongzhuGame({ rng }), 3), hand: cards("KH 3H"), handCounts: [1, 1, 1, 2] };
    const view = { ...start, turn: 3 as Seat, currentTrick: trick("9H 4H 2H", 0).plays };
    const choice = (...completedTricks: ReturnType<typeof trick>[]) => chooseGongzhuCard({ ...view, completedTricks }).rank;
    expect(choice(trick("AH 5H 6H 7H", 0), trick("QH 10H 8H JH", 0))).toBe("K");
    expect(choice(trick("AH 5H 6H 7H", 0), trick("8H 10H QH JH", 2))).toBe("3");
  });
});
