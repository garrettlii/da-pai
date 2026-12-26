import { useEffect, useState, useSyncExternalStore } from "react";
import type { PlayerGameView } from "@shengji/game-engine";
import type { GongzhuView } from "@shengji/game-engine/gongzhu";
import type { OnlineSession } from "../client/OnlineSession";
import { GameScreen } from "./GameScreen";
import { GongzhuScreen } from "./gongzhu/GongzhuScreen";
import { Landing } from "./Landing";
import { Lobby } from "./Lobby";

declare global {
  interface Window {
    /** Development/E2E only: this player's own projection (never present in production builds). */
    __SHENGJI_VIEW__?: PlayerGameView | null;
    __GONGZHU_VIEW__?: GongzhuView | null;
  }
}

export function OnlineApp({ session, onPlayLocal }: { session: OnlineSession; onPlayLocal?: () => void }) {
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const view = state.snapshot?.view ?? null;
  const gongzhuView = state.gongzhu?.view ?? null;

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    window.__SHENGJI_VIEW__ = view;
    window.__GONGZHU_VIEW__ = gongzhuView;
  }, [view, gongzhuView]);

  if (!state.lobby) return <Landing session={session} state={state} onPlayLocal={onPlayLocal} />;
  if (state.lobby.tutorial && !state.snapshot) {
    return (
      <div className="flex h-full items-center justify-center text-lg text-white" role="status">
        Starting the tutorial…
      </div>
    );
  }
  if (state.lobby.started && state.gongzhu) {
    return (
      <GongzhuScreen
        client={session.gameClient}
        update={state.gongzhu}
        roomCode={state.lobby.code}
        isHost={state.lobby.seats[state.lobby.you]?.isHost === true}
        connected={state.connection === "connected"}
        onLeave={() => void session.leave()}
        onEndGame={() => void session.newMatch()}
      />
    );
  }
  if (!state.lobby.started || !state.snapshot) return <Lobby session={session} lobby={state.lobby} />;

  const lobby = state.lobby;
  if (lobby.tutorial) {
    return (
      <GameScreen
        client={session.gameClient}
        tutorial
        headerExtra={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-black/30 px-4 py-1 text-xs text-white/85">
            <span className="font-semibold">Tutorial · one deck vs three bots</span>
            {state.connection !== "connected" && (
              <span className="rounded bg-amber-300 px-2 font-semibold text-amber-950" role="status" data-testid="reconnecting">
                Connection lost — reconnecting…
              </span>
            )}
            <button type="button" className="ml-auto underline" onClick={() => void session.leave()} data-testid="exit-tutorial">
              Exit tutorial
            </button>
          </div>
        }
        devPanel={import.meta.env.DEV && lobby.debug ? <OnlineDevPanel session={session} /> : undefined}
        matchOverActions={<MatchOverActions session={session} isHost tutorial />}
      />
    );
  }
  return (
    <GameScreen
      client={session.gameClient}
      onToggleHistoryEnabled={
        lobby.seats[lobby.you]?.isHost === true ? (allow) => void session.setHistory(allow) : undefined
      }
      headerExtra={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-black/30 px-4 py-1 text-xs text-white/85">
          <span>
            Room <span className="font-mono font-bold tracking-widest">{lobby.code}</span>
          </span>
          {state.connection !== "connected" && (
            <span className="rounded bg-amber-300 px-2 font-semibold text-amber-950" role="status" data-testid="reconnecting">
              Connection lost — reconnecting…
            </span>
          )}
          <LeaveButton session={session} />
        </div>
      }
      devPanel={import.meta.env.DEV && lobby.debug ? <OnlineDevPanel session={session} /> : undefined}
      matchOverActions={<MatchOverActions session={session} isHost={lobby.seats[lobby.you]?.isHost === true} />}
    />
  );
}

function MatchOverActions({ session, isHost, tutorial = false }: { session: OnlineSession; isHost: boolean; tutorial?: boolean }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      {error && <span className="text-sm text-rose-700">{error}</span>}
      {!isHost && <span className="text-sm text-slate-600">The host can start another match.</span>}
      <button type="button" className="btn btn-light border border-slate-300" onClick={() => void session.leave()}>
        {tutorial ? "Exit tutorial" : "Leave room"}
      </button>
      {isHost && (
        <button
          type="button"
          className="btn btn-gold"
          onClick={() => void session.newMatch().then((r) => setError(r.ok ? null : r.error.message))}
          data-testid="new-match"
        >
          Play again
        </button>
      )}
    </>
  );
}

function LeaveButton({ session }: { session: OnlineSession }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" className="ml-auto underline" onClick={() => setConfirming(true)}>
        Leave table
      </button>
    );
  }
  return (
    <span className="ml-auto flex items-center gap-2">
      Leave? Your seat stays reserved until the room expires, but this browser forgets it.
      <button type="button" className="btn-xs bg-rose-500" onClick={() => void session.leave()}>
        Leave
      </button>
      <button type="button" className="btn-xs" onClick={() => setConfirming(false)}>
        Stay
      </button>
    </span>
  );
}

/** Rendered only when the server reports debug mode (never in production). */
function OnlineDevPanel({ session }: { session: OnlineSession }) {
  const [message, setMessage] = useState<string | null>(null);
  const run = (action: "autoPlay" | "fastForward") =>
    void session.debug(action).then((r) => setMessage(r.ok ? "OK" : r.error.message));
  return (
    <section className="space-y-2 rounded-xl bg-fuchsia-950/40 p-3 text-xs text-white" aria-label="Developer tools" data-testid="dev-panel">
      <h2 className="font-bold uppercase tracking-wide text-fuchsia-200">Dev tools (server debug mode)</h2>
      <div className="flex flex-wrap gap-1">
        <button type="button" className="btn-xs" onClick={() => run("autoPlay")} data-testid="dev-autoplay">
          Auto-play my move
        </button>
        <button type="button" className="btn-xs" onClick={() => run("fastForward")} data-testid="dev-fast-forward">
          Jump to final trick
        </button>
      </div>
      {message && <div className="text-fuchsia-200">{message}</div>}
    </section>
  );
}
