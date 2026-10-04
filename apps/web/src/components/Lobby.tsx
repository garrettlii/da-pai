import { useState } from "react";
import { getRuleSet, teamOf, type DeckMode, type Seat } from "@shengji/game-engine";
import type { LobbyState, SeatInfo } from "@shengji/shared";
import type { OnlineSession } from "../client/OnlineSession";
import { seatName } from "../ui/labels";

export interface LobbyProps {
  session: OnlineSession;
  lobby: LobbyState;
}

const MODES: DeckMode[] = ["one-deck", "two-deck"];

function modeDescription(mode: DeckMode): string {
  const rules = getRuleSet(mode);
  return `${rules.deckCount * 54} cards · ${rules.cardsPerPlayer} each · ${rules.kittySize}-card kitty · ${rules.baseAttackScore} pts per level${
    rules.allowPairs ? " · pairs & tractors" : ""
  }`;
}

export function Lobby({ session, lobby }: LobbyProps) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isHost = lobby.seats[lobby.you]?.isHost === true;
  const seated = lobby.seats.filter((s) => s.name !== null).length;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(lobby.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("Copy failed — select the code and copy it manually.");
    }
  };

  const report = (result: { ok: true } | { ok: false; error: { message: string } }) => setError(result.ok ? null : result.error.message);

  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-6 p-4 sm:p-6" data-testid="lobby">
      <section className="flex flex-col items-center gap-2 text-center">
        <span className="text-sm font-semibold uppercase tracking-widest text-emerald-100/80">Room code</span>
        <div className="flex items-center gap-3">
          <output className="select-all rounded-xl bg-black/30 px-4 py-2 font-mono text-4xl font-black tracking-[0.25em]" data-testid="room-code">
            {lobby.code}
          </output>
          <button type="button" className="btn btn-light" onClick={() => void copy()} data-testid="copy-code">
            {copied ? "Copied!" : "Copy Code"}
          </button>
        </div>
        <p className="text-sm text-white/70">Share this code with three friends. Teams: North + South vs East + West.</p>
      </section>

      <section className="grid w-full max-w-xl grid-cols-3 grid-rows-3 gap-2" aria-label="Seats">
        <SeatSlot info={lobby.seats[0]} you={lobby.you} className="col-start-2 row-start-1" />
        {/* Compass layout; play runs counter-clockwise N → W → S → E. */}
        <SeatSlot info={lobby.seats[1]} you={lobby.you} className="col-start-1 row-start-2" />
        <div className="col-start-2 row-start-2 flex items-center justify-center rounded-2xl bg-black/15 text-sm text-white/60">
          {seated} / 4 seated
        </div>
        <SeatSlot info={lobby.seats[3]} you={lobby.you} className="col-start-3 row-start-2" />
        <SeatSlot info={lobby.seats[2]} you={lobby.you} className="col-start-2 row-start-3" />
      </section>

      <fieldset className="w-full max-w-xl rounded-2xl bg-black/25 p-4">
        <legend className="px-1 text-sm font-semibold">Game mode {isHost ? "" : "(host chooses)"}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {MODES.map((mode) => (
            <label
              key={mode}
              className={`flex cursor-pointer flex-col rounded-xl border-2 px-3 py-2 ${
                lobby.deckMode === mode ? "border-amber-300 bg-amber-300/15" : "border-white/15"
              } ${isHost ? "" : "cursor-default opacity-80"}`}
            >
              <span className="flex items-center gap-2 font-bold">
                <input
                  type="radio"
                  name="deck-mode"
                  value={mode}
                  checked={lobby.deckMode === mode}
                  disabled={!isHost}
                  onChange={() => void session.setMode(mode).then(report)}
                  data-testid={`mode-${mode}`}
                />
                {mode === "one-deck" ? "1 deck" : "2 decks"}
              </span>
              <span className="text-xs text-white/75">{modeDescription(mode)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-center gap-3">
        {isHost ? (
          <button
            type="button"
            className="btn btn-gold px-8 text-base"
            disabled={seated !== 4}
            onClick={() => void session.start().then(report)}
            data-testid="start-game"
          >
            Start Game
          </button>
        ) : (
          <span className="text-white/80" role="status">
            Waiting for the host to start…
          </span>
        )}
        <button type="button" className="btn btn-ghost" onClick={() => void session.leave()} data-testid="leave-room">
          Leave
        </button>
        {import.meta.env.DEV && lobby.debug && (
          <button type="button" className="btn btn-ghost border border-fuchsia-300/60" onClick={() => void session.debug("addBots").then(report)} data-testid="add-bots">
            Fill empty seats with bots (dev)
          </button>
        )}
      </div>
      {isHost && seated !== 4 && <p className="text-sm text-white/70">Start is enabled when exactly four players are seated.</p>}
      {error && (
        <p className="text-sm font-semibold text-rose-300" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function SeatSlot({ info, you, className }: { info: SeatInfo | undefined; you: Seat; className: string }) {
  if (!info) return null;
  const team = teamOf(info.seat);
  const mine = info.seat === you;
  return (
    <div
      className={`flex min-h-20 flex-col items-center justify-center rounded-2xl border-2 px-2 py-2 text-center ${
        mine ? "border-amber-300 bg-amber-300/10" : "border-white/10 bg-black/25"
      } ${className}`}
      data-testid={`lobby-seat-${info.seat}`}
    >
      <span className="text-xs font-semibold uppercase tracking-wide text-white/60">
        {seatName(info.seat)} · Team {team}
      </span>
      {info.name ? (
        <span className="flex max-w-full items-center gap-1 font-bold">
          <span className={`h-2 w-2 shrink-0 rounded-full ${info.connected ? "bg-emerald-400" : "bg-slate-400"}`} aria-label={info.connected ? "connected" : "disconnected"} />
          <span className="truncate">{info.name}</span>
        </span>
      ) : (
        <span className="italic text-white/50">Open seat</span>
      )}
      <span className="flex gap-1 text-[11px] font-semibold">
        {info.isHost && <span className="rounded bg-amber-300 px-1.5 text-amber-950">Host</span>}
        {mine && <span className="rounded bg-sky-200 px-1.5 text-sky-950">You</span>}
        {info.isBot && <span className="rounded bg-slate-200 px-1.5 text-slate-800">Bot</span>}
      </span>
    </div>
  );
}
