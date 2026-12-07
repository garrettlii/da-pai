import {
  applyCommand,
  chooseBotCommand,
  createGame,
  createSeededRng,
  getPlayerView,
  SEATS,
  type Card,
  type DeckMode,
  type GameCommand,
  type GameState,
  type PlayerCommand,
  type PlayerGameView,
  type Rng,
} from "../src/index.js";

export interface SimulationHooks {
  /** Called after every accepted command with the new state. */
  afterCommand?: (state: GameState, command: GameCommand) => void;
  /** Replaces the default bot for some or all seats. */
  chooseCommand?: (view: PlayerGameView, rng: Rng) => PlayerCommand | null;
}

export interface SimulationResult {
  state: GameState;
  commands: number;
  rounds: number;
}

/**
 * Drives a match with four bots and the system commands a server would issue.
 * Throws if any bot command is rejected.
 */
export function simulateMatch(deckMode: DeckMode, seed: string, maxRounds: number, hooks: SimulationHooks = {}): SimulationResult {
  const rng: Rng = createSeededRng(seed);
  // Mostly the real first round (抢庄); sometimes a fixed first dealer.
  const firstDealer = rng.nextInt(4) === 0 ? SEATS[rng.nextInt(4)] : "steal";
  let state = createGame({ deckMode, rng, firstDealer });
  let commands = 0;
  let rounds = 1;

  const apply = (command: GameCommand): boolean => {
    const result = applyCommand(state, command, { rng });
    if (!result.ok) return false;
    state = result.state;
    commands++;
    hooks.afterCommand?.(state, command);
    return true;
  };

  const botTurns = (): boolean => {
    let acted = false;
    for (const seat of SEATS) {
      const view = getPlayerView(state, seat);
      const command = hooks.chooseCommand ? hooks.chooseCommand(view, rng) : chooseBotCommand(view, rng);
      if (!command) continue;
      if (!apply(command)) {
        const result = applyCommand(state, command);
        throw new Error(`Bot ${seat} command rejected: ${JSON.stringify(command)} → ${result.ok ? "?" : result.error.code}`);
      }
      acted = true;
    }
    return acted;
  };

  for (let guard = 0; guard < 100000; guard++) {
    switch (state.phase) {
      case "DEALING_AND_DECLARING":
        botTurns();
        if (state.phase === "DEALING_AND_DECLARING") apply({ type: "DEAL_CARD" });
        break;
      case "KITTY_TRUMP_REVEAL":
        botTurns();
        if (state.phase === "KITTY_TRUMP_REVEAL") apply({ type: "ADVANCE_KITTY_REVEAL" });
        break;
      case "TRUMP_FINALIZATION":
        if (!botTurns()) apply({ type: "FINALIZE_TRUMP" });
        break;
      case "DEALER_BURY":
      case "PLAYING":
        if (!botTurns()) throw new Error(`No bot acted during ${state.phase}`);
        break;
      case "ROUND_SCORING":
        if (rounds >= maxRounds) return { state, commands, rounds };
        apply({ type: "START_NEXT_ROUND" });
        rounds++;
        break;
      case "MATCH_COMPLETE":
        return { state, commands, rounds };
    }
  }
  throw new Error("Simulation did not terminate");
}

/** Every physical card's current location; used for conservation checks. */
export function allCardLocations(state: GameState): Card[] {
  const round = state.round;
  const beforePickup = state.phase === "DEALING_AND_DECLARING" || state.phase === "KITTY_TRUMP_REVEAL" || state.phase === "TRUMP_FINALIZATION";
  const handTotal = state.rules.cardsPerPlayer * 4;
  return [
    ...round.hands.flat(),
    ...round.completedTricks.flatMap((t) => t.plays.flatMap((p) => p.cards)),
    ...(round.currentTrick?.plays.flatMap((p) => p.cards) ?? []),
    ...round.buried,
    ...(beforePickup ? [...round.deck.slice(round.dealtCount, handTotal), ...round.kitty] : []),
  ];
}
