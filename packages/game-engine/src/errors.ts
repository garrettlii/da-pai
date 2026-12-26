/** Machine-readable rule violations returned by the engine. */
export type RuleViolationCode =
  | "WRONG_PHASE"
  | "NOT_YOUR_TURN"
  | "NOT_DEALER"
  | "CARD_NOT_IN_HAND"
  | "DUPLICATE_CARD"
  | "NO_CARDS"
  | "INVALID_TRUMP_DECLARATION"
  | "TRUMP_ALREADY_LOCKED"
  | "SINGLE_CANNOT_OVERRIDE_SINGLE"
  | "PAIR_CANNOT_OVERRIDE_PAIR"
  | "JOKER_CANNOT_DECLARE"
  | "ALREADY_PASSED"
  | "CANNOT_REVOLT"
  | "WRONG_CARD_COUNT"
  | "LEAD_MUST_BE_SINGLE_SUIT"
  | "MUST_FOLLOW_SUIT"
  | "MUST_PLAY_PAIR"
  | "MUST_PLAY_TRACTOR"
  | "MUST_BURY_EXACT_COUNT"
  | "MISSING_RNG";

export interface RuleViolation {
  code: RuleViolationCode;
  message: string;
}

export function violation(code: RuleViolationCode, message: string): RuleViolation {
  return { code, message };
}
