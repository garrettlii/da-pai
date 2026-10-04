/**
 * Development-only local table: the authoritative engine runs in the browser
 * with bots. Includes debug tools (GAMERULES §45). Never rendered in
 * production builds.
 */
import { useEffect, useState } from "react";
import {
  createDeck,
  createPlayingState,
  createSeededRng,
  getRuleSet,
  parseCards,
  RANKS,
  SEAT_NAMES,
  SEATS,
  seatAfter,
  shuffle,
  SUITS,
  SUIT_NAME,
  type Card,
  type DeckMode,
  type GameState,
  type Rank,
  type Seat,
  type Suit,
} from "@shengji/game-engine";
import { DEFAULT_TIMING, FAST_TIMING, INSTANT_TIMING, type TableTiming } from "@shengji/shared";
import { LocalGameClient } from "../client/LocalGameClient";
import { GameScreen } from "./GameScreen";

type Speed = "normal" | "fast" | "instant";

const SPEEDS: Record<Speed, TableTiming> = {
  normal: DEFAULT_TIMING,
  fast: FAST_TIMING,
  instant: { ...INSTANT_TIMING, finalizationWindowMs: 1500 },
};

interface Settings {
  deckMode: DeckMode;
  seed: string;
  speed: Speed;
  bots: Seat[];
  scenario: { kind: "deal" } | { kind: "state"; state: GameState };
}

function randomSeed(): string {
  return Math.random().toString(36).slice(2, 8);
}

/** Random deal with trump/level forced, starting directly in PLAYING (dealer has buried the last cards). */
function forcedTrumpState(deckMode: DeckMode, seed: string, trumpSuit: Suit, levelRank: Rank, dealer: Seat): GameState {
  const rules = getRuleSet(deckMode);
  const deck = shuffle(createDeck(rules.deckCount), createSeededRng(seed));
  const hands: [Card[], Card[], Card[], Card[]] = [[], [], [], []];
  deck.slice(0, rules.cardsPerPlayer * 4).forEach((card, i) => hands[seatAfter(dealer, i)].push(card));
  return createPlayingState({ deckMode, hands, buried: deck.slice(rules.cardsPerPlayer * 4), trumpSuit, levelRank, dealer });
}

export function LocalGame({ onExit }: { onExit: () => void }) {
  const [settings, setSettings] = useState<Settings>({ deckMode: "one-deck", seed: randomSeed(), speed: "normal", bots: [1, 2, 3], scenario: { kind: "deal" } });
  const [generation, setGeneration] = useState(0);

  // Created in an effect (not useMemo) so StrictMode's double-invocation never leaks a running table.
  const [client, setClient] = useState<LocalGameClient | null>(null);
  useEffect(() => {
    const created = new LocalGameClient({
      deckMode: settings.deckMode,
      seed: settings.seed,
      botSeats: settings.bots,
      controlledSeat: 0,
      timing: SPEEDS[settings.speed],
      initialState: settings.scenario.kind === "state" ? settings.scenario.state : undefined,
    });
    setClient(created);
    return () => created.dispose();
  }, [generation]); // settings always change together with `generation`

  const restart = (patch: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...patch }));
    setGeneration((g) => g + 1);
  };

  if (!client) return null;
  return (
    <GameScreen
      key={generation}
      client={client}
      headerExtra={
        <div className="flex items-center gap-2 bg-fuchsia-950/70 px-4 py-1 text-xs text-fuchsia-100">
          <span className="font-bold">DEV · local table</span>
          <span>seed {settings.seed}</span>
          <button type="button" className="underline" onClick={onExit}>
            exit
          </button>
        </div>
      }
      devPanel={<DevPanel client={client} settings={settings} onRestart={restart} />}
      matchOverActions={
        <button type="button" className="btn btn-gold" onClick={() => restart({ seed: randomSeed(), scenario: { kind: "deal" } })}>
          New game
        </button>
      }
    />
  );
}

function DevPanel({ client, settings, onRestart }: { client: LocalGameClient; settings: Settings; onRestart: (patch: Partial<Settings>) => void }) {
  const [seed, setSeed] = useState(settings.seed);
  const [message, setMessage] = useState<string | null>(null);
  const [trumpSuit, setTrumpSuit] = useState<Suit>("hearts");
  const [levelRank, setLevelRank] = useState<Rank>("2");
  const [customHands, setCustomHands] = useState<string[]>(["", "", "", ""]);
  const [controlled, setControlled] = useState<Seat>(client.seat);
  const [bots, setBots] = useState<Set<Seat>>(new Set(settings.bots));

  useEffect(() => {
    setControlled(client.seat);
    setBots(new Set(settings.bots));
  }, [client, settings.bots]);

  const report = (result: { ok: true } | { ok: false; error: { message: string } }) => setMessage(result.ok ? "OK" : result.error.message);

  const loadCustomHands = () => {
    try {
      const hands = customHands.map((text) => parseCards(text)) as [Card[], Card[], Card[], Card[]];
      onRestart({ scenario: { kind: "state", state: createPlayingState({ deckMode: settings.deckMode, hands, trumpSuit, levelRank }) }, seed });
      setMessage("Loaded custom hands");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="space-y-2 rounded-xl bg-fuchsia-950/40 p-3 text-xs text-white" aria-label="Developer tools" data-testid="dev-panel">
      <h2 className="font-bold uppercase tracking-wide text-fuchsia-200">Dev tools</h2>
      <div className="flex flex-wrap items-center gap-1">
        <label className="flex items-center gap-1">
          Seed
          <input className="w-20 rounded bg-white/90 px-1 text-slate-900" value={seed} onChange={(e) => setSeed(e.target.value)} />
        </label>
        <button type="button" className="btn-xs" onClick={() => setSeed(randomSeed())}>
          🎲
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        <button type="button" className="btn-xs" onClick={() => onRestart({ seed, scenario: { kind: "deal" } })}>
          New game
        </button>
        <button
          type="button"
          className="btn-xs"
          onClick={() => onRestart({ seed, deckMode: settings.deckMode === "one-deck" ? "two-deck" : "one-deck", scenario: { kind: "deal" } })}
        >
          Switch to {settings.deckMode === "one-deck" ? "2 decks" : "1 deck"}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        Speed:
        {(["normal", "fast", "instant"] as Speed[]).map((speed) => (
          <button key={speed} type="button" className={`btn-xs ${settings.speed === speed ? "bg-fuchsia-500" : ""}`} onClick={() => onRestart({ speed, seed })}>
            {speed}
          </button>
        ))}
      </div>
      <div className="space-y-1">
        <div>Bots (seat 1–3 by default):</div>
        <div className="flex flex-wrap gap-2">
          {SEATS.map((seat) => (
            <label key={seat} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={bots.has(seat)}
                onChange={(e) => {
                  client.setBot(seat, e.target.checked);
                  setBots((prev) => {
                    const next = new Set(prev);
                    if (e.target.checked) next.add(seat);
                    else next.delete(seat);
                    return next;
                  });
                }}
              />
              {SEAT_NAMES[seat]}
            </label>
          ))}
        </div>
      </div>
      <label className="flex items-center gap-1">
        Control seat
        <select
          className="rounded bg-white/90 px-1 text-slate-900"
          value={controlled}
          onChange={(e) => {
            const seat = Number(e.target.value) as Seat;
            client.setControlledSeat(seat);
            setControlled(seat);
          }}
        >
          {SEATS.map((seat) => (
            <option key={seat} value={seat}>
              {SEAT_NAMES[seat]}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap gap-1">
        <button type="button" className="btn-xs" onClick={() => report(client.autoPlay())} data-testid="dev-autoplay">
          Auto-play my move
        </button>
        <button type="button" className="btn-xs" onClick={() => report(client.fastForwardToFinalTrick())}>
          Jump to final trick
        </button>
      </div>
      <div className="space-y-1 border-t border-white/10 pt-2">
        <div className="flex flex-wrap items-center gap-1">
          Force trump
          <select className="rounded bg-white/90 px-1 text-slate-900" value={trumpSuit} onChange={(e) => setTrumpSuit(e.target.value as Suit)}>
            {SUITS.map((s) => (
              <option key={s} value={s}>
                {SUIT_NAME[s]}
              </option>
            ))}
          </select>
          level
          <select className="rounded bg-white/90 px-1 text-slate-900" value={levelRank} onChange={(e) => setLevelRank(e.target.value as Rank)}>
            {RANKS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="btn-xs"
          onClick={() => onRestart({ seed, scenario: { kind: "state", state: forcedTrumpState(settings.deckMode, seed, trumpSuit, levelRank, 0) } })}
        >
          Deal with forced trump
        </button>
      </div>
      <details className="border-t border-white/10 pt-2">
        <summary className="cursor-pointer">Force specific hands</summary>
        <p className="my-1 text-white/70">Notation: 7H 10S AD SJ BJ, second copy 7H#1. Equal sizes; uses the trump/level above.</p>
        {SEATS.map((seat) => (
          <input
            key={seat}
            className="mb-1 w-full rounded bg-white/90 px-1 text-slate-900"
            placeholder={SEAT_NAMES[seat]}
            value={customHands[seat]}
            onChange={(e) => setCustomHands((prev) => prev.map((h, i) => (i === seat ? e.target.value : h)))}
          />
        ))}
        <button type="button" className="btn-xs" onClick={loadCustomHands}>
          Load hands
        </button>
      </details>
      {message && <div className="text-fuchsia-200">{message}</div>}
    </section>
  );
}
