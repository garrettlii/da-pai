import { useState, type FormEvent } from "react";
import { AVATAR_OPTION_COUNTS, MAX_NAME_LENGTH, normalizeDisplayName, normalizeRoomCode, parseAvatar, ROOM_CODE_LENGTH, type Avatar } from "@shengji/shared";
import type { OnlineSession, SessionState } from "../client/OnlineSession";
import { toggleChineseOnly, useChineseOnly } from "../ui/locale";
import { Zh } from "./Zh";
import { DEFAULT_AVATAR, FACE_NAMES, HAIR_NAMES, PlayerAvatar, SHIRT_COLORS, SKIN_TONES } from "./Avatar";

const NAME_KEY = "shengji:name";
const AVATAR_KEY = "shengji:avatar";

function initialAvatar(): Avatar {
  try {
    return parseAvatar(JSON.parse(localStorage.getItem(AVATAR_KEY) ?? "null")) ?? DEFAULT_AVATAR;
  } catch {
    return DEFAULT_AVATAR;
  }
}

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
  const zhOnly = useChineseOnly();
  const [name, setName] = useState(initialName);
  const [code, setCode] = useState(initialCode);
  const [avatar, setAvatar] = useState(initialAvatar);
  const [busy, setBusy] = useState<"create" | "join" | "tutorial" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const online = state.connection === "connected";
  const validName = normalizeDisplayName(name) !== null;
  const validCode = normalizeRoomCode(code) !== null;

  const remember = () => {
    try {
      localStorage.setItem(NAME_KEY, name.trim());
      localStorage.setItem(AVATAR_KEY, JSON.stringify(avatar));
    } catch {
      // Name memory is a convenience only.
    }
  };

  const run = async (kind: "create" | "join" | "tutorial") => {
    setError(null);
    setBusy(kind);
    remember();
    const response =
      kind === "create"
        ? await session.create(name, avatar)
        : kind === "join"
          ? await session.join(name, code, avatar)
          : await session.tutorial(validName ? name : "", avatar);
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
      <div className="absolute right-4 top-4">
        <button
          type="button"
          onClick={() => toggleChineseOnly()}
          aria-pressed={zhOnly}
          data-testid="zh-only-toggle"
          className={`btn-xs border px-2.5 py-1 text-xs ${
            zhOnly ? "border-amber-300/70 bg-amber-400/25 text-amber-100" : "border-white/15"
          }`}
        >
          <Zh placement="bottom">{zhOnly ? "纯中文" : "中英"}</Zh>
        </button>
      </div>
      <header className="text-center">
        <h1 className="text-5xl font-black tracking-tight">
          <Zh placement="bottom">升级</Zh> <span className="text-emerald-200/60">·</span> <Zh placement="bottom">拱猪</Zh>
          {!zhOnly && <span className="mt-1 block text-2xl font-bold text-emerald-200">Sheng Ji · Gong Zhu</span>}
        </h1>
        <p className="mt-2 text-emerald-100/80">
          {zhOnly ? (
            "四人牌桌 · 开房后选择玩法"
          ) : (
            "Two card games for four. Pick one in the room."
          )}
        </p>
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
        <div className="flex items-center gap-4">
          <PlayerAvatar avatar={avatar} className="h-24 w-24 drop-shadow-[0_6px_10px_rgba(0,0,0,0.45)] sm:h-28 sm:w-28" />
          <div className="min-w-0 flex-1 space-y-1.5" data-testid="avatar-editor">
            <AvatarSlider label={zhOnly ? "表情" : "Face"} part="face" avatar={avatar} onChange={setAvatar} valueLabel={(i) => (zhOnly ? FACE_NAMES[i]!.zh : FACE_NAMES[i]!.en)} />
            <AvatarSlider label={zhOnly ? "肤色" : "Skin"} part="skin" avatar={avatar} onChange={setAvatar} swatch={(i) => SKIN_TONES[i]!} />
            <AvatarSlider label={zhOnly ? "发型" : "Hair"} part="hair" avatar={avatar} onChange={setAvatar} valueLabel={(i) => (zhOnly ? HAIR_NAMES[i]!.zh : HAIR_NAMES[i]!.en)} />
            <AvatarSlider label={zhOnly ? "上衣" : "Shirt"} part="shirt" avatar={avatar} onChange={setAvatar} swatch={(i) => SHIRT_COLORS[i]!} />
          </div>
        </div>

        <label className="block">
          <span className="mb-1 block text-sm font-semibold">{zhOnly ? "昵称" : "Display name"}</span>
          <input
            className="w-full rounded-lg bg-white px-3 py-2 text-slate-900 focus-visible:outline focus-visible:outline-3 focus-visible:outline-sky-300"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="nickname"
            placeholder={zhOnly ? "输入你的名字" : "Your name"}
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
          {busy === "create" ? (zhOnly ? "创建中…" : "Creating…") : zhOnly ? <Zh>创建房间</Zh> : "Create Room"}
        </button>

        <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-white/60">
          <span className="h-px flex-1 bg-white/20" /> {zhOnly ? "或" : "or"} <span className="h-px flex-1 bg-white/20" />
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
              placeholder={zhOnly ? "房间号" : "Room code"}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              data-testid="code-input"
            />
          </label>
          <button type="submit" className="btn btn-light" disabled={!online || !validName || !validCode || busy !== null} data-testid="join-room">
            {busy === "join" ? (zhOnly ? "加入中…" : "Joining…") : zhOnly ? <Zh>加入房间</Zh> : "Join Room"}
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
        <span className="text-sm text-emerald-100/80">{zhOnly ? "新手入门？" : "New to Sheng Ji?"}</span>
        <button type="button" className="btn btn-light" disabled={!online || busy !== null} onClick={() => void run("tutorial")} data-testid="start-tutorial">
          {busy === "tutorial" ? (zhOnly ? "启动中…" : "Starting…") : zhOnly ? <Zh>教程</Zh> : "Learn to play — tutorial vs bots"}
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

function AvatarSlider({
  label,
  part,
  avatar,
  onChange,
  valueLabel,
  swatch,
}: {
  label: string;
  part: keyof Avatar;
  avatar: Avatar;
  onChange: (next: Avatar) => void;
  valueLabel?: (index: number) => string;
  swatch?: (index: number) => string;
}) {
  const value = avatar[part];
  return (
    <label className="grid grid-cols-[3rem_1fr_3.75rem] items-center gap-2 text-xs font-semibold text-emerald-50/90">
      <span>{label}</span>
      <input
        type="range"
        min={0}
        max={AVATAR_OPTION_COUNTS[part] - 1}
        step={1}
        value={value}
        onChange={(e) => onChange({ ...avatar, [part]: Number(e.target.value) })}
        className="avatar-range w-full"
        data-testid={`avatar-${part}`}
      />
      {swatch ? (
        <span className="h-4 w-4 justify-self-end rounded-full ring-2 ring-white/40" style={{ background: swatch(value) }} aria-hidden />
      ) : (
        <span className="truncate text-right font-normal text-white/70">{valueLabel?.(value)}</span>
      )}
    </label>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="relative flex h-full flex-col items-center justify-center-safe gap-6 overflow-y-auto p-6">{children}</div>;
}
