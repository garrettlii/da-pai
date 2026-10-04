/**
 * 甩牌 — throws (GAMERULES.md §25–28).
 *
 * A throw is a multi-card lead in one effective suit that is not a single
 * pair or tractor. It is split canonically (longest tractors, pairs, singles)
 * and succeeds only if no OPPONENT (the leader's partner is ignored) holds a
 * strictly stronger component of the same type in the same effective suit.
 *
 * The server sees every hand to decide this, but only the outcome and the
 * forced component are ever made public — never which opponent or which
 * hidden cards could beat the throw.
 */
import type { Card } from "./cards.js";
import type { TrumpContext } from "./ranking.js";
import { SEATS, teamOf, type Seat } from "./seats.js";
import { canBeatComponent, type Component } from "./structure.js";
import type { LeadAnalysis } from "./trick.js";

export type ThrowEvaluation = { ok: true } | { ok: false; forced: Component };

/**
 * Failed-throw policy ("weakest-component"): the leader must lead the
 * weakest of the components that failed (could be beaten). Components are
 * never split, so a failed pair or tractor is played intact. Weakness is the
 * component's top card on the effective-rank ladder; on equal rank the
 * smaller structure is weaker. In one-deck mode this is always the lowest
 * thrown card, because anything that beats a card also beats every weaker one.
 *
 * Kept isolated so the policy can be changed in one place.
 */
export function resolveFailedThrow(failedComponents: readonly Component[]): Component {
  const sorted = failedComponents.slice().sort((a, b) => a.topStrength - b.topStrength || a.cards.length - b.cards.length);
  const weakest = sorted[0];
  if (!weakest) throw new Error("resolveFailedThrow: no failed components");
  return weakest;
}

export function evaluateThrow(lead: LeadAnalysis, leader: Seat, hands: readonly (readonly Card[])[], ctx: TrumpContext): ThrowEvaluation {
  const opponents = SEATS.filter((s) => teamOf(s) !== teamOf(leader));
  const failed = lead.components.filter((component) => opponents.some((seat) => canBeatComponent(hands[seat] ?? [], component, ctx)));
  if (failed.length === 0) return { ok: true };
  return { ok: false, forced: resolveFailedThrow(failed) };
}
