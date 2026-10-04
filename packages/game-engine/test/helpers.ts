import { expect } from "vitest";
import {
  applyCommand,
  parseCards,
  type Card,
  type CommandContext,
  type GameCommand,
  type GameEvent,
  type GameState,
  type Rank,
  type Suit,
  type TrumpContext,
} from "../src/index.js";

/** Parse cards: "7H 7H#1 SJ BJ 10S". */
export const cs = (text: string): Card[] => parseCards(text);
export const ids = (text: string): string[] => cs(text).map((c) => c.id);

export const ctx = (levelRank: Rank, trumpSuit: Suit | null): TrumpContext => ({ levelRank, trumpSuit });

/** Applies a command and asserts success. */
export function run(state: GameState, command: GameCommand, context?: CommandContext): { state: GameState; events: GameEvent[] } {
  const result = applyCommand(state, command, context);
  if (!result.ok) throw new Error(`Command ${command.type} failed: ${result.error.code} — ${result.error.message}`);
  return { state: result.state, events: result.events };
}

/** Applies a command and asserts it fails with `code`. */
export function expectError(state: GameState, command: GameCommand, code: string): void {
  const result = applyCommand(state, command);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe(code);
}

export function dealCards(state: GameState, count: number): GameState {
  let s = state;
  for (let i = 0; i < count; i++) s = run(s, { type: "DEAL_CARD" }).state;
  return s;
}

export function idsOf(cards: readonly Card[]): string[] {
  return cards.map((c) => c.id).sort();
}
