import { useState } from "react";
import { getRuleSet, teamOf, type DeckMode, type Seat } from "@shengji/game-engine";
import type { GameKind, LobbyState, SeatInfo } from "@shengji/shared";
import type { OnlineSession } from "../client/OnlineSession";
import { seatName, TEAM_NAME_ZH } from "../ui/labels";
import { toggleChineseOnly, useChineseOnly } from "../ui/locale";
import { Zh } from "./Zh";

export interface LobbyProps {
  session: OnlineSession;
  lobby: LobbyState;
}

const GAMES: { game: GameKind; zh: string; en: string; zhNote: string; enNote: string }[] = [
  { game: "sheng-ji", zh: "升级", en: "Sheng Ji", zhNote: "两队对战，抢分升级", enNote: "Two teams race up the levels" },
  { game: "gong-zhu", zh: "拱猪", en: "Gong Zhu", zhNote: "各自为战，别吃到猪！", enNote: "Every player alone. Don't catch the pig!" },
];

const MODES: DeckMode[] = ["one-deck", "two-deck"];

function modeDescription(mode: DeckMode, zhOnly: boolean): string {
  const rules = getRuleSet(mode);
  if (zhOnly) {
    return `${rules.deckCount * 54}张 · 每人${rules.cardsPerPlayer}张 · ${rules.kittySize}张底牌 · ${rules.baseAttackScore}分一级${
      rules.allowPairs ? " · 含对子与拖拉机" : ""
    }`;
  }
  return `${rules.deckCount * 54} cards · ${rules.cardsPerPlayer} each · ${rules.kittySize}-card kitty · ${rules.baseAttackScore} pts per level${
    rules.allowPairs ? " · pairs & tractors" : ""
  }`;
}

export function Lobby({ session, lobby }: LobbyProps) {
  const zhOnly = useChineseOnly();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isHost = lobby.seats[lobby.you]?.isHost === true;
  const teams = lobby.game === "sheng-ji";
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
    <div className="relative flex h-full flex-col items-center justify-center-safe gap-6 overflow-y-auto p-4 sm:p-6" data-testid="lobby">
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
      <section className="flex flex-col items-center gap-2 text-center">
        <span className="text-sm font-semibold uppercase tracking-widest text-emerald-100/80">
          {zhOnly ? <Zh>房间号</Zh> : "Room code"}
        </span>
        <div className="flex items-center gap-3">
          <output className="select-all rounded-xl bg-black/30 px-4 py-2 font-mono text-4xl font-black tracking-[0.25em]" data-testid="room-code">
            {lobby.code}
          </output>
          <button type="button" className="btn btn-light" onClick={() => void copy()} data-testid="copy-code">
            {zhOnly ? (copied ? <Zh>已复制</Zh> : <Zh>复制</Zh>) : copied ? "Copied!" : "Copy Code"}
          </button>
        </div>
        <p className="text-sm text-white/70">
          {zhOnly
            ? `将房间号分享给好友${teams ? "（北+南 对 东+西）" : ""}。点空位换座，房主可加电脑。`
            : `Share this code with friends.${teams ? " Teams: North + South vs East + West." : ""} Tap an open seat to move; the host can add bots.`}
        </p>
      </section>

      <fieldset className="grid w-full max-w-xl grid-cols-2 gap-2" aria-label={zhOnly ? "游戏" : "Game"}>
        {GAMES.map((g) => (
          <label
            key={g.game}
            className={`flex flex-col rounded-2xl border-2 px-3 py-2.5 ${lobby.game === g.game ? "border-amber-300 bg-amber-300/15" : "border-white/15 bg-black/25"} ${
              isHost ? "cursor-pointer" : "cursor-default"
            } has-focus-visible:outline-3 has-focus-visible:outline-sky-300`}
          >
            <input
              type="radio"
              name="game"
              className="sr-only"
              value={g.game}
              checked={lobby.game === g.game}
              disabled={!isHost}
              onChange={() => void session.setGame(g.game).then(report)}
              data-testid={`game-${g.game}`}
            />
            <span className="text-lg font-black">
              <Zh>{g.zh}</Zh> {!zhOnly && g.en}
            </span>
            <span className="text-xs text-white/75">{zhOnly ? g.zhNote : g.enNote}</span>
          </label>
        ))}
      </fieldset>

      <section className="grid w-full max-w-xl grid-cols-3 grid-rows-3 gap-2" aria-label="Seats">
        <SeatSlot info={lobby.seats[0]} you={lobby.you} zhOnly={zhOnly} teams={teams} isHost={isHost} session={session} report={report} className="col-start-2 row-start-1" />
        {/* Compass layout; play runs counter-clockwise N → W → S → E. */}
        <SeatSlot info={lobby.seats[1]} you={lobby.you} zhOnly={zhOnly} teams={teams} isHost={isHost} session={session} report={report} className="col-start-1 row-start-2" />
        <div className="col-start-2 row-start-2 flex items-center justify-center rounded-2xl bg-black/15 text-sm text-white/60">
          {zhOnly ? `${seated} / 4 已入座` : `${seated} / 4 seated`}
        </div>
        <SeatSlot info={lobby.seats[3]} you={lobby.you} zhOnly={zhOnly} teams={teams} isHost={isHost} session={session} report={report} className="col-start-3 row-start-2" />
        <SeatSlot info={lobby.seats[2]} you={lobby.you} zhOnly={zhOnly} teams={teams} isHost={isHost} session={session} report={report} className="col-start-2 row-start-3" />
      </section>

      {teams && (
        <fieldset className="w-full max-w-xl rounded-2xl bg-black/25 p-4">
          <legend className="px-1 text-sm font-semibold">
            {zhOnly ? `牌局模式${isHost ? "" : "（房主选择）"}` : `Game mode ${isHost ? "" : "(host chooses)"}`}
          </legend>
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
                  {mode === "one-deck" ? (zhOnly ? <Zh>一副牌</Zh> : "1 deck") : zhOnly ? <Zh>两副牌</Zh> : "2 decks"}
                </span>
                <span className="text-xs text-white/75">{modeDescription(mode, zhOnly)}</span>
              </label>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/10 pt-3 text-sm">
            <div>
              <div className="font-semibold">{zhOnly ? "出牌记录" : "Move history"}</div>
              <div className="text-xs text-white/70">
                {zhOnly ? "允许玩家在右上角查看本局出牌记录" : "Allow players to expand a collapsible move log at the table"}
              </div>
            </div>
            <label className={`flex items-center gap-2 font-semibold ${isHost ? "cursor-pointer" : "cursor-default opacity-80"}`}>
              <input
                type="checkbox"
                checked={lobby.allowHistory}
                disabled={!isHost}
                onChange={(e) => void session.setHistory(e.target.checked).then(report)}
                data-testid="toggle-history-setting"
              />
              <span>{zhOnly ? (lobby.allowHistory ? "开启" : "关闭") : lobby.allowHistory ? "Enabled" : "Disabled"}</span>
            </label>
          </div>
        </fieldset>
      )}

      {/* Pinned on phones, where the seats push it below the fold. */}
      <div className="sticky -bottom-4 z-10 -mx-4 flex w-screen flex-wrap items-center justify-center gap-3 bg-[#06301c] px-4 py-3 sm:static sm:mx-0 sm:w-auto sm:bg-transparent sm:p-0">
        {isHost ? (
          <button
            type="button"
            className="btn btn-gold px-8 text-base"
            disabled={seated !== 4}
            onClick={() => void session.start().then(report)}
            data-testid="start-game"
          >
            {zhOnly ? <Zh>开始游戏</Zh> : "Start Game"}
          </button>
        ) : (
          <span className="text-white/80" role="status">
            {zhOnly ? "等待房主开始…" : "Waiting for the host to start…"}
          </span>
        )}
        <button type="button" className="btn btn-ghost" onClick={() => void session.leave()} data-testid="leave-room">
          {zhOnly ? <Zh>离开</Zh> : "Leave"}
        </button>
        {import.meta.env.DEV && lobby.debug && (
          <button type="button" className="btn btn-ghost border border-fuchsia-300/60" onClick={() => void session.debug("addBots").then(report)} data-testid="add-bots">
            Fill empty seats with bots (dev)
          </button>
        )}
      </div>
      {isHost && seated !== 4 && <p className="text-sm text-white/70">Fill every seat with a player or a bot to start.</p>}
      {error && (
        <p className="text-sm font-semibold text-rose-300" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

interface SeatSlotProps {
  info: SeatInfo | undefined;
  you: Seat;
  zhOnly: boolean;
  /** Seats belong to teams (Sheng Ji). */
  teams: boolean;
  isHost: boolean;
  session: OnlineSession;
  report: (result: { ok: true } | { ok: false; error: { message: string } }) => void;
  className: string;
}

function SeatSlot({ info, you, zhOnly, teams, isHost, session, report, className }: SeatSlotProps) {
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
        {zhOnly ? (
          <>
            <Zh>{seatName(info.seat, true)}</Zh>
            {teams && (
              <>
                {" "}
                · <Zh>{TEAM_NAME_ZH[team]}</Zh>
              </>
            )}
          </>
        ) : (
          `${seatName(info.seat)}${teams ? ` · Team ${team}` : ""}`
        )}
      </span>
      {info.name ? (
        <span className="flex max-w-full items-center gap-1 font-bold">
          <span className={`h-2 w-2 shrink-0 rounded-full ${info.connected ? "bg-emerald-400" : "bg-slate-400"}`} aria-label={info.connected ? "connected" : "disconnected"} />
          <span className="truncate">{info.name}</span>
        </span>
      ) : (
        <span className="italic text-white/50">{zhOnly ? "空位" : "Open seat"}</span>
      )}
      <span className="flex gap-1 text-[11px] font-semibold">
        {info.isHost && <span className="rounded bg-amber-300 px-1.5 text-amber-950">{zhOnly ? <Zh>房主</Zh> : "Host"}</span>}
        {mine && <span className="rounded bg-sky-200 px-1.5 text-sky-950">{zhOnly ? <Zh>你</Zh> : "You"}</span>}
        {info.isBot && <span className="rounded bg-slate-200 px-1.5 text-slate-800">{zhOnly ? <Zh>电脑</Zh> : "Bot"}</span>}
      </span>
      <span className="mt-1 flex flex-wrap justify-center gap-1 empty:hidden">
        {!info.name && (
          <button type="button" className="btn-xs border border-white/25 px-2 py-0.5 text-xs" onClick={() => void session.moveSeat(info.seat).then(report)} data-testid={`sit-${info.seat}`}>
            {zhOnly ? <Zh>坐这里</Zh> : "Sit here"}
          </button>
        )}
        {isHost && (!info.name || info.isBot) && (
          <button
            type="button"
            className="btn-xs border border-white/25 px-2 py-0.5 text-xs"
            onClick={() => void session.setBot(info.seat, !info.isBot).then(report)}
            data-testid={`toggle-bot-${info.seat}`}
          >
            {info.isBot ? (zhOnly ? <Zh>移除电脑</Zh> : "Remove bot") : zhOnly ? <Zh>加电脑</Zh> : "Add bot"}
          </button>
        )}
      </span>
    </div>
  );
}
