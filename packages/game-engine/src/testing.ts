/**
 * Builders for crafted states, used by engine tests and development-only
 * debug tools (forced hands, forced trump, jump to final trick).
 */
import { createDeck, type Card, type Rank, type Suit } from "./cards.js";
import { createGame, handSizeToDeal } from "./game.js";
import { createSeededRng, shuffle, type Rng } from "./rng.js";
import { getRuleSet, type DeckMode } from "./rules.js";
import { seatAfter, teamOf, type Seat, type Team } from "./seats.js";
import type { GameState } from "./state.js";

export interface ArrangeDeckOptions {
  deckMode: DeckMode;
  /** First seat dealt (the dealer; North in a first-round steal). */
  dealer?: Seat;
  /** Cards each seat receives first, in order. */
  hands?: Partial<Record<Seat, Card[]>>;
  /** Kitty cards in reveal order (a prefix of the kitty if shorter). */
  kitty?: Card[];
  /** Shuffles the unspecified cards. */
  rng?: Rng;
}

/** Builds a full deck order that deals the requested cards to the requested seats. */
export function arrangeDeck(options: ArrangeDeckOptions): Card[] {
  const rules = getRuleSet(options.deckMode);
  const dealer = options.dealer ?? 0;
  const handTotal = handSizeToDeal(rules);
  const slots: (Card | null)[] = new Array<Card | null>(handTotal + rules.kittySize).fill(null);
  const used = new Set<string>();
  const place = (index: number, card: Card): void => {
    if (used.has(card.id)) throw new Error(`arrangeDeck: card ${card.id} used twice`);
    used.add(card.id);
    slots[index] = card;
  };
  for (const [seatKey, cards] of Object.entries(options.hands ?? {})) {
    const seat = Number(seatKey) as Seat;
    const offset = (seat - dealer + 4) % 4;
    (cards ?? []).forEach((card, j) => place(j * 4 + offset, card));
  }
  (options.kitty ?? []).forEach((card, j) => place(handTotal + j, card));
  const rest = shuffle(
    createDeck(rules.deckCount).filter((c) => !used.has(c.id)),
    options.rng ?? createSeededRng("arrange"),
  );
  return slots.map((slot) => slot ?? (rest.shift() as Card));
}

export interface CraftedPlayingOptions {
  deckMode: DeckMode;
  /** Hands of equal size (may be shorter than a full hand to start mid-round). */
  hands: [Card[], Card[], Card[], Card[]];
  buried?: Card[];
  trumpSuit: Suit;
  /** Level rank, i.e. the defending team's level. Defaults to that team's level (2). */
  levelRank?: Rank;
  dealer?: Seat;
  /** Who leads the next trick; defaults to the dealer. */
  leader?: Seat;
  teamLevels?: Partial<Record<Team, Rank>>;
  attackerPoints?: number;
  roundNumber?: number;
}

/** A state in PLAYING phase with exactly the given hands and buried kitty. */
export function createPlayingState(options: CraftedPlayingOptions): GameState {
  const sizes = new Set(options.hands.map((h) => h.length));
  if (sizes.size !== 1) throw new Error("createPlayingState: hands must be the same size");
  const dealer = options.dealer ?? 0;
  const defendingTeam = teamOf(dealer);
  const teamLevels: Record<Team, Rank> = { A: "2", B: "2", ...options.teamLevels };
  if (options.levelRank) teamLevels[defendingTeam] = options.levelRank;
  const base = createGame({ deckMode: options.deckMode, rng: createSeededRng("crafted"), firstDealer: dealer, teamLevels });
  const leader = options.leader ?? dealer;
  const buried = options.buried ?? [];
  return {
    ...base,
    phase: "PLAYING",
    roundNumber: options.roundNumber ?? 1,
    levelRank: teamLevels[defendingTeam],
    round: {
      ...base.round,
      deck: [...options.hands.flat(), ...buried],
      dealtCount: handSizeToDeal(base.rules),
      hands: [options.hands[0].slice(), options.hands[1].slice(), options.hands[2].slice(), options.hands[3].slice()],
      kitty: buried.slice(),
      trump: { source: "declaration", suit: options.trumpSuit },
      buried: buried.slice(),
      currentTrick: { leader, plays: [] },
      turn: leader,
      attackerPoints: options.attackerPoints ?? 0,
    },
  };
}

/** Seats in play order for a trick led by `leader`. */
export function playOrder(leader: Seat): Seat[] {
  return [0, 1, 2, 3].map((i) => seatAfter(leader, i));
}
