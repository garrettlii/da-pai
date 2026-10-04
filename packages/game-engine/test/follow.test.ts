import { describe, expect, it } from "vitest";
import {
  analyzeLead,
  createSeededRng,
  createDeck,
  getEffectiveSuit,
  ONE_DECK_RULES,
  shuffle,
  suggestFollow,
  TWO_DECK_RULES,
  validateFollow,
  type Card,
  type LeadAnalysis,
  type RuleSet,
  type TrumpContext,
} from "../src/index.js";
import { cs, ctx } from "./helpers.js";

function lead(cards: string, k: TrumpContext, rules: RuleSet): LeadAnalysis {
  const result = analyzeLead(cs(cards), k, rules);
  if (!result.ok) throw new Error(result.error.code);
  return result.lead;
}

function check(hand: string, played: string, l: LeadAnalysis, k: TrumpContext, rules: RuleSet): string | null {
  return validateFollow(cs(hand), cs(played), l, k, rules)?.code ?? null;
}

describe("suit following (one deck)", () => {
  const k = ctx("7", "clubs");
  const R = ONE_DECK_RULES;

  it("cannot discard another suit while holding the led effective suit", () => {
    const l = lead("AH", k, R);
    expect(check("3H 4S", "4S", l, k, R)).toBe("MUST_FOLLOW_SUIT");
    expect(check("3H 4S", "3H", l, k, R)).toBeNull();
  });

  it("an off-suit level card is not part of its printed suit", () => {
    const l = lead("5H", k, R);
    expect(check("7H 4S", "4S", l, k, R)).toBeNull(); // 7♥ is trump, so the player is void in hearts
    const trumpLead = lead("3C", k, R);
    expect(check("7H 4S", "4S", trumpLead, k, R)).toBe("MUST_FOLLOW_SUIT");
  });

  it("must exhaust the suit when short, then play anything", () => {
    const l = lead("AH KH QH", k, R);
    expect(check("3H 4H 4S 5S", "3H 4S 5S", l, k, R)).toBe("MUST_FOLLOW_SUIT");
    expect(check("3H 4H 4S 5S", "3H 4H 5S", l, k, R)).toBeNull();
  });

  it("a void player may ruff or discard freely", () => {
    const l = lead("AH", k, R);
    expect(check("3C 4S", "3C", l, k, R)).toBeNull();
    expect(check("3C 4S", "4S", l, k, R)).toBeNull();
  });

  it("wrong card count is rejected", () => {
    expect(check("3H 4H", "3H 4H", lead("AH", k, R), k, R)).toBe("WRONG_CARD_COUNT");
  });

  it("never invokes pair/tractor obligations", () => {
    const l = lead("AH KH", k, R); // a two-card throw of singles
    expect(l.shape.totalPairs).toBe(0);
    expect(check("3H 4H 9H", "3H 9H", l, k, R)).toBeNull();
  });
});

describe("pair following (two decks)", () => {
  const k = ctx("7", "clubs");
  const R = TWO_DECK_RULES;
  const l = lead("QH QH#1", k, R);

  it("must play a pair in the suit when holding one", () => {
    expect(check("3H 3H#1 5H 9S", "3H 5H", l, k, R)).toBe("MUST_PLAY_PAIR");
    expect(check("3H 3H#1 5H 9S", "3H 3H#1", l, k, R)).toBeNull();
  });

  it("without a pair, two singles from the suit are fine", () => {
    expect(check("3H 5H 9S", "3H 5H", l, k, R)).toBeNull();
  });

  it("with one card in the suit, play it and fill with anything", () => {
    expect(check("3H 9S 9S#1", "9S 9S#1", l, k, R)).toBe("MUST_FOLLOW_SUIT");
    expect(check("3H 9S 9S#1", "3H 9S", l, k, R)).toBeNull();
  });

  it("two unrelated singles do not count as a pair for the obligation", () => {
    expect(check("7H 7S 3C", "7H 3C", lead("AC AC#1", k, R), k, R)).toBeNull();
  });
});

describe("tractor following (two decks)", () => {
  const k = ctx("7", "clubs");
  const R = TWO_DECK_RULES;

  it("must play a tractor of the led length when holding one", () => {
    const l = lead("AH AH#1 KH KH#1", k, R);
    expect(check("9H 9H#1 8H 8H#1 4H 4H#1", "9H 9H#1 4H 4H#1", l, k, R)).toBe("MUST_PLAY_TRACTOR");
    expect(check("9H 9H#1 8H 8H#1 4H 4H#1", "9H 9H#1 8H 8H#1", l, k, R)).toBeNull();
  });

  it("the level gap counts: 8♥8♥6♥6♥ is a tractor with 7 as level", () => {
    const l = lead("AH AH#1 KH KH#1", k, R);
    expect(check("8H 8H#1 6H 6H#1 3H 4H", "8H 8H#1 3H 4H", l, k, R)).toBe("MUST_PLAY_TRACTOR");
    expect(check("8H 8H#1 6H 6H#1 3H 4H", "8H 8H#1 6H 6H#1", l, k, R)).toBeNull();
  });

  it("without a tractor, must play as many pairs as possible", () => {
    const l = lead("AH AH#1 KH KH#1", k, R);
    expect(check("9H 9H#1 4H 4H#1 2H", "9H 9H#1 4H 2H", l, k, R)).toBe("MUST_PLAY_PAIR");
    expect(check("9H 9H#1 4H 4H#1 2H", "9H 9H#1 4H 4H#1", l, k, R)).toBeNull();
    expect(check("9H 9H#1 4H 2H", "9H 9H#1 4H 2H", l, k, R)).toBeNull();
  });

  it("3-pair tractor lead: longest available tractor first, then pairs, then singles", () => {
    const l = lead("AH AH#1 KH KH#1 QH QH#1", k, R);
    const hand = "9H 9H#1 8H 8H#1 4H 4H#1 2H 2H#1 KS"; // 4 and 2 are not adjacent (3 between)
    expect(check(hand, "9H 9H#1 8H 8H#1 4H 4H#1", l, k, R)).toBeNull();
    expect(check(hand, "9H 9H#1 4H 4H#1 2H 2H#1", l, k, R)).toBe("MUST_PLAY_TRACTOR");
    expect(check(hand, "9H 9H#1 8H 8H#1 4H 2H", l, k, R)).toBe("MUST_PLAY_PAIR");
  });

  it("short in suit: exhaust it and fill with anything", () => {
    const l = lead("AH AH#1 KH KH#1", k, R);
    expect(check("9H 9H#1 3S 4S 5S", "9H 9H#1 3S 4S", l, k, R)).toBeNull();
    expect(check("9H 9H#1 3S 4S 5S", "9H 3S 4S 5S", l, k, R)).toBe("MUST_FOLLOW_SUIT");
  });

  it("trump tractor lead obliges trump tractors (trump ladder)", () => {
    const l = lead("SJ SJ#1 7C 7C#1", k, R);
    expect(check("7H 7H#1 AC AC#1 3C 3C#1", "7H 7H#1 3C 3C#1", l, k, R)).toBe("MUST_PLAY_TRACTOR");
    expect(check("7H 7H#1 AC AC#1 3C 3C#1", "7H 7H#1 AC AC#1", l, k, R)).toBeNull();
  });

  it("works for tractors longer than two pairs without special cases", () => {
    const l = lead("AH AH#1 KH KH#1 QH QH#1 JH JH#1", k, R);
    const hand = "10H 10H#1 9H 9H#1 8H 8H#1 6H 6H#1 3H";
    expect(check(hand, "10H 10H#1 9H 9H#1 8H 8H#1 6H 6H#1", l, k, R)).toBeNull();
  });
});

describe("throw following (two decks)", () => {
  const k = ctx("7", "clubs");
  const R = TWO_DECK_RULES;

  it("matches as much of the throw's structure as the hand permits", () => {
    const l = lead("AH KH KH#1", k, R); // pair + single
    expect(check("9H 9H#1 4H 2S", "9H 4H 2S", l, k, R)).toBe("MUST_FOLLOW_SUIT");
    expect(check("9H 9H#1 4H 2S", "9H 4H 9H#1", l, k, R)).toBeNull();
    expect(check("9H 9H#1 4H 3H", "9H 4H 3H", l, k, R)).toBe("MUST_PLAY_PAIR");
  });
});

describe("suggested follows are always legal (fuzz)", () => {
  for (const rules of [ONE_DECK_RULES, TWO_DECK_RULES]) {
    it(`${rules.deckMode}`, () => {
      const rng = createSeededRng(`follow-fuzz-${rules.deckMode}`);
      const k = ctx("7", "hearts");
      for (let trial = 0; trial < 400; trial++) {
        const deck = shuffle(createDeck(rules.deckCount), rng);
        const handSize = rules.cardsPerPlayer;
        const leaderHand = deck.slice(0, handSize);
        const followerHand = deck.slice(handSize, handSize * 2);
        // Lead: a random subset of one effective suit from the leader's hand (any shape).
        const suit = getEffectiveSuit(leaderHand[rng.nextInt(handSize)] as Card, k);
        const inSuit = leaderHand.filter((c) => getEffectiveSuit(c, k) === suit);
        const leadCards = inSuit.filter(() => rng.nextInt(3) === 0);
        if (leadCards.length === 0) leadCards.push(inSuit[0] as Card);
        const analysis = analyzeLead(leadCards, k, rules);
        if (!analysis.ok) throw new Error("lead should be single-suit");
        for (const preferRuff of [false, true]) {
          const play = suggestFollow(followerHand, analysis.lead, k, rules, { preferRuff });
          const error = validateFollow(followerHand, play, analysis.lead, k, rules);
          expect(error, `trial ${trial}: ${leadCards.map((c) => c.id)} vs ${followerHand.map((c) => c.id)}`).toBeNull();
        }
      }
    });
  }
});
