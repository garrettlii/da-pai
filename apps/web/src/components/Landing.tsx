import { useState, type FormEvent } from "react";
import { MAX_NAME_LENGTH, normalizeDisplayName, normalizeRoomCode, ROOM_CODE_LENGTH } from "@shengji/shared";
import type { OnlineSession, SessionState } from "../client/OnlineSession";

const NAME_KEY = "shengji:name";

function initialName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

function initialCode(): string {
  const fromUrl = new URLSearchParams(window.location.search).get("room");
  return fromUrl ? fromUrl.toUpperCase().slice(0, ROOM_CODE_LENGTH) : "";
}

export interface LandingProps {
  session: OnlineSession;
  state: SessionState;
  onPlayLocal?: () => void;
}

export function Landing({ session, state, onPlayLocal }: LandingProps) {
  const [name, setName] = useState(initialName);
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState<"create" | "join" | "tutorial" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const online = state.connection === "connected";
  const validName = normalizeDisplayName(name) !== null;
  const validCode = normalizeRoomCode(code) !== null;

  const remember = () => {
    try {
      localStorage.setItem(NAME_KEY, name.trim());
    } catch {
      // Name memory is a convenience only.
    }
  };

  const run = async (kind: "create" | "join" | "tutorial") => {
    setError(null);
    setBusy(kind);
    remember();
    const response =
      kind === "create" ? await session.create(name) : kind === "join" ? await session.join(name, code) : await session.tutorial(validName ? name : "");
    setBusy(null);
    if (!response.ok) setError(response.error.message);
  };

  const onJoin = (event: FormEvent) => {
    event.preventDefault();
    if (validName && validCode) void run("join");
  };

  if (state.resuming) {
    return (
      <Centered>
        <p className="text-lg" role="status">
          Rejoining your room…
        </p>
        <button type="button" className="btn btn-ghost" onClick={() => session.forget()}>
          Cancel
        </button>
      </Centered>
    );
  }

  return (
    <Centered>
      <header className="text-center">
        <h1 className="text-5xl font-black tracking-tight">
          升级 <span className="text-3xl font-bold text-emerald-200">Sheng Ji</span>
        </h1>
        <p className="mt-2 text-emerald-100/80">Four players · two teams · 1 or 2 decks</p>
      </header>

      {state.notice && (
        <div className="flex max-w-md items-start gap-2 rounded-lg bg-amber-200 px-3 py-2 text-sm text-amber-950" role="status">
          <span className="flex-1">{state.notice}</span>
          <button type="button" className="font-bold" onClick={() => session.dismissNotice()} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <div className="w-full max-w-md space-y-4 rounded-2xl bg-black/25 p-5 shadow-xl">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">Display name</span>
          <input
            className="w-full rounded-lg bg-white px-3 py-2 text-slate-900 focus-visible:outline focus-visible:outline-3 focus-visible:outline-sky-300"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="nickname"
            placeholder="Your name"
            onChange={(e) => setName(e.target.value)}
            data-testid="name-input"
          />
        </label>

        <button
          type="button"
          className="btn btn-gold w-full text-base"
          disabled={!online || !validName || busy !== null}
          onClick={() => void run("create")}
          data-testid="create-room"
        >
          {busy === "create" ? "Creating…" : "Create Room"}
        </button>

        <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-white/60">
          <span className="h-px flex-1 bg-white/20" /> or <span className="h-px flex-1 bg-white/20" />
        </div>

        <form className="flex gap-2" onSubmit={onJoin}>
          <label className="flex-1">
            <span className="sr-only">Room code</span>
            <input
              className="w-full rounded-lg bg-white px-3 py-2 font-mono text-lg uppercase tracking-[0.3em] text-slate-900 placeholder:tracking-normal focus-visible:outline focus-visible:outline-3 focus-visible:outline-sky-300"
              value={code}
              maxLength={ROOM_CODE_LENGTH + 1}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="Room code"
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              data-testid="code-input"
            />
          </label>
          <button type="submit" className="btn btn-light" disabled={!online || !validName || !validCode || busy !== null} data-testid="join-room">
            {busy === "join" ? "Joining…" : "Join Room"}
          </button>
        </form>

        {error && (
          <p className="text-sm font-semibold text-rose-300" role="alert" data-testid="landing-error">
            {error}
          </p>
        )}
        {!online && (
          <p className="text-sm text-white/70" role="status">
            {state.connection === "connecting" ? "Connecting to the game server…" : "Cannot reach the game server. Retrying…"}
          </p>
        )}
      </div>

      <div className="flex flex-col items-center gap-1 text-center">
        <span className="text-sm text-emerald-100/80">New to Sheng Ji?</span>
        <button type="button" className="btn btn-light" disabled={!online || busy !== null} onClick={() => void run("tutorial")} data-testid="start-tutorial">
          {busy === "tutorial" ? "Starting…" : "Learn to play — tutorial vs bots"}
        </button>
      </div>

      {import.meta.env.DEV && onPlayLocal && (
        <button type="button" className="btn btn-ghost" onClick={onPlayLocal} data-testid="play-local">
          Play locally vs bots (dev)
        </button>
      )}
    </Centered>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-full flex-col items-center justify-center gap-6 p-6">{children}</div>;
}
