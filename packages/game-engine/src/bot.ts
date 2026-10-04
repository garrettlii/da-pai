/**
 * Strategy-free bots: they only need to produce legal actions. A bot sees
 * exactly what a human in its seat sees (its PlayerGameView), so bots can
 * never cheat with hidden information.
 */
import type { Card } from "./cards.js";
import { getDeclarationOptions } from "./declaration.js";
import type { PlayerCommand } from "./game.js";
import { leadCandidates, sortByDiscardPreference, suggestFollow } from "./hints.js";
import { getEffectiveSuit, type TrumpContext } from "./ranking.js";
import type { Rng } from "./rng.js";
import { analyzeLead } from "./trick.js";
import type { PlayerGameView } from "./view.js";

export interface BotOptions {
  /** Chance per opportunity to declare trump when a declaration is available. */
  declareChance?: number;
  /** Chance to attempt a throw when leading. */
  throwChance?: number;
  /** Always lead a single card (debug fast-forward keeps hand sizes in step). */
  leadSinglesOnly?: boolean;
}

function pick<T>(items: readonly T[], rng: Rng): T {
  return items[rng.nextInt(items.length)] as T;
}

export function viewTrumpContext(view: PlayerGameView): TrumpContext {
  return { levelRank: view.levelRank, trumpSuit: view.trumpSuit };
}

function chooseLead(view: PlayerGameView, rng: Rng, throwChance: number, singlesOnly: boolean): Card[] {
  const ctx = viewTrumpContext(view);
  if (singlesOnly) return [sortByDiscardPreference(view.hand, ctx)[0] as Card];
  const { tractors, pairs, singles } = leadCandidates(view.hand, ctx, view.rules);
  const roll = rng.nextInt(100) / 100;
  if (roll < throwChance) {
    // Attempt a throw: the two or three strongest cards of a random suit.
    const suit = getEffectiveSuit(pick(view.hand, rng), ctx);
    const inSuit = sortByDiscardPreference(
      view.hand.filter((c) => getEffectiveSuit(c, ctx) === suit),
      ctx,
    ).reverse();
    if (inSuit.length >= 2) return inSuit.slice(0, Math.min(inSuit.length, 2 + rng.nextInt(2)));
  }
  if (tractors.length > 0 && rng.nextInt(2) === 0) return pick(tractors, rng);
  if (pairs.length > 0 && rng.nextInt(2) === 0) return pick(pairs, rng);
  return pick(singles, rng);
}

/** Next action for a bot in `view.seat`, or null if it has nothing to do right now. */
export function chooseBotCommand(view: PlayerGameView, rng: Rng, options: BotOptions = {}): PlayerCommand | null {
  const seat = view.seat;
  const declareChance = options.declareChance ?? 0.35;
  switch (view.phase) {
    case "DEALING_AND_DECLARING":
    case "KITTY_TRUMP_REVEAL":
    case "TRUMP_FINALIZATION": {
      const choices = getDeclarationOptions(view.hand, view.declaration, view.levelRank, view.rules);
      const pairs = choices.filter((c) => c.kind === "pair");
      const pool = pairs.length > 0 ? pairs : choices;
      // First-round last call: passing would only cause a redeal, so always take the deal if possible.
      const lastCall = view.phase === "TRUMP_FINALIZATION" && view.trump === null;
      if (pool.length > 0 && (lastCall || rng.nextInt(100) / 100 < declareChance)) {
        return { type: "DECLARE_TRUMP", seat, cardIds: pick(pool, rng).cards.map((c) => c.id) };
      }
      if (view.phase === "TRUMP_FINALIZATION" && !view.finalizationPasses.includes(seat)) {
        return { type: "PASS_DECLARATION", seat };
      }
      return null;
    }
    case "DEALER_BURY": {
      if (seat !== view.dealer) return null;
      const ctx = viewTrumpContext(view);
      const bury = sortByDiscardPreference(view.hand, ctx).slice(0, view.rules.kittySize);
      return { type: "BURY_CARDS", seat, cardIds: bury.map((c) => c.id) };
    }
    case "PLAYING": {
      if (view.turn !== seat || !view.currentTrick) return null;
      const ctx = viewTrumpContext(view);
      const leadPlay = view.currentTrick.plays[0];
      if (!leadPlay) {
        const cards = chooseLead(view, rng, options.throwChance ?? 0.1, options.leadSinglesOnly ?? false);
        return { type: "PLAY_CARDS", seat, cardIds: cards.map((c) => c.id) };
      }
      const analysis = analyzeLead(leadPlay.cards, ctx, view.rules);
      if (!analysis.ok) return null;
      const cards = suggestFollow(view.hand, analysis.lead, ctx, view.rules, { preferRuff: rng.nextInt(2) === 0 });
      return { type: "PLAY_CARDS", seat, cardIds: cards.map((c) => c.id) };
    }
    default:
      return null;
  }
}
