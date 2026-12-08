import { useState, type ReactNode } from "react";
import type { GamePhase, PlayerGameView } from "@shengji/game-engine";
import { SUIT_SYMBOL, teamOf } from "@shengji/game-engine";
import type { TableMeta } from "@shengji/shared";
import { isDealUpForGrabs, isRedSuit, PHASE_LABEL, playerDisplayName, suitName } from "../ui/labels";
import { toggleChineseOnly, useChineseOnly } from "../ui/locale";
import { sfx } from "../ui/sfx";
import { CapturedPointsTray } from "./TableAnchors";
import { Bi, Zh } from "./Zh";

function PhaseBadge({ phase, zhOnly }: { phase: GamePhase; zhOnly: boolean }) {
  if (!zhOnly) {
    switch (phase) {
      case "DEALING_AND_DECLARING":
        return (
          <>
            Dealing · <Zh placement="bottom">亮主</Zh>
          </>
        );
      case "KITTY_TRUMP_REVEAL":
        return (
          <>
            <Zh placement="bottom">翻底牌</Zh> · Kitty reveal
          </>
        );
      case "TRUMP_FINALIZATION":
        return (
          <>
            <Zh placement="bottom">反主</Zh> window
          </>
        );
      case "DEALER_BURY":
        return (
          <>
            <Zh placement="bottom">扣底</Zh> · Burying
          </>
        );
      default:
        return <>{PHASE_LABEL[phase]}</>;
    }
  }
  switch (phase) {
    case "DEALING_AND_DECLARING":
      return (
        <>
          <Zh placement="bottom">发牌中</Zh> · <Zh placement="bottom">亮主</Zh>
        </>
      );
    case "KITTY_TRUMP_REVEAL":
      return <Zh placement="bottom">翻底牌</Zh>;
    case "TRUMP_FINALIZATION":
      return <Zh placement="bottom">反主</Zh>;
    case "DEALER_BURY":
      return <Zh placement="bottom">扣底</Zh>;
    case "PLAYING":
      return <Zh placement="bottom">进行中</Zh>;
    case "ROUND_SCORING":
      return <Zh placement="bottom">本局结束</Zh>;
    case "MATCH_COMPLETE":
      return <Zh placement="bottom">全胜结束</Zh>;
  }
}

function scoreTierLabel(points: number, baseAttackScore: number, shutoutMaxAttackScore: number, zhOnly: boolean): ReactNode {
  if (points <= shutoutMaxAttackScore) {
    return zhOnly ? (
      <>
        <Zh placement="bottom">光头</Zh> (+2<Zh placement="bottom">级</Zh>)
      </>
    ) : (
      "Shutout (+2 def)"
    );
  }
  if (points < baseAttackScore) {
    return zhOnly ? `差${baseAttackScore - points}分升1级` : `Need ${baseAttackScore - points} for +1`;
  }
  const levels = Math.floor(points / baseAttackScore);
  const toNext = baseAttackScore - (points % baseAttackScore);
  return zhOnly ? `+${levels}级 · 差${toNext}分再升` : `+${levels} lvl · ${toNext} to next`;
}

function Item({ label, children, testId }: { label: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div className="flex flex-col leading-tight" data-testid={testId}>
      <span className="hidden text-[10px] font-semibold uppercase tracking-wide text-emerald-100/70 sm:block" data-item-label>
        {label}
      </span>
      <span className="font-semibold text-white">{children}</span>
    </div>
  );
}

export interface StatusBarProps {
  view: PlayerGameView;
  meta: TableMeta;
  onOpenLastTrick?: () => void;
  onOpenBuriedKitty?: () => void;
  onOpenHistory?: () => void;
  historyOpen?: boolean;
  historyCount?: number;
  onToggleHistoryEnabled?: (allow: boolean) => void;
  /** Move history, dropped down as an overlay under the History button. */
  historyPanel?: ReactNode;
}

export function StatusBar({
  view,
  meta,
  onOpenLastTrick,
  onOpenBuriedKitty,
  onOpenHistory,
  historyOpen = false,
  historyCount,
  onToggleHistoryEnabled,
  historyPanel,
}: StatusBarProps) {
  const [muted, setMuted] = useState(() => sfx.isMuted());
  const [mobileDetails, setMobileDetails] = useState(false);
  const zhOnly = useChineseOnly();
  const trumpSuit = view.trumpSuit;
  const open = isDealUpForGrabs(view);
  const base = view.rules.baseAttackScore;
  const maxBar = base * 2;
  const pts = view.attackerPoints;
  const progressPct = Math.min(100, Math.max(0, (pts / maxBar) * 100));
  const tierLabel = scoreTierLabel(pts, base, view.rules.shutoutMaxAttackScore, zhOnly);
  const hasLastTrick = view.completedTricks.length > 0;
  const hasBuriedKitty = Boolean(view.buried && view.buried.length > 0);
  const historyEnabled = meta.allowHistory;
  const showTools = Boolean(
    (onOpenLastTrick && hasLastTrick) ||
      (onOpenBuriedKitty && hasBuriedKitty) ||
      (onOpenHistory && historyEnabled) ||
      onToggleHistoryEnabled,
  );

  const onToggleMute = () => {
    const next = sfx.toggleMuted();
    setMuted(next);
    if (!next) sfx.select();
  };

  return (
    <header
      className={`pointer-events-none relative ${mobileDetails ? "z-50" : "z-20"} flex shrink-0 flex-nowrap items-start justify-between gap-1.5 px-2 pt-2 text-xs sm:gap-3 sm:px-5 sm:pt-4 sm:text-sm`}
      data-testid="status-bar"
    >
      {/* Top-left HUD island: match context + language/audio controls */}
      <div className="pointer-events-auto flex min-w-0 max-w-full flex-wrap items-center gap-x-2.5 gap-y-1 rounded-2xl border border-white/15 bg-black/55 px-2.5 py-1.5 shadow-xl sm:bg-black/45 sm:backdrop-blur-md sm:gap-x-3.5 sm:gap-y-1.5 sm:px-3.5 sm:py-2">
        <Item label={<Bi zh="主" en="Trump" zhOnly={zhOnly} placement="bottom" />} testId="status-trump">
          {trumpSuit ? (
            <span className={`rounded bg-white px-1.5 ${isRedSuit(trumpSuit) ? "text-red-600" : "text-slate-900"}`}>
              {SUIT_SYMBOL[trumpSuit]}{" "}
              {zhOnly ? <Zh placement="bottom">{suitName(trumpSuit, true)}</Zh> : suitName(trumpSuit, false)}
            </span>
          ) : (
            <span className="text-white/70">—</span>
          )}
        </Item>

        <Item label={<Bi zh="级牌" en="Level" zhOnly={zhOnly} placement="bottom" />} testId="status-level">
          <Zh placement="bottom">打</Zh> {view.levelRank}
        </Item>

        <div
          className={`${mobileDetails ? "flex" : "hidden"} absolute inset-x-2 top-full z-50 mt-1.5 flex-wrap items-start gap-x-4 gap-y-2.5 rounded-2xl border border-white/20 bg-[#08301c] p-3 text-sm shadow-[0_18px_40px_rgba(0,0,0,0.6)] sm:contents [&_[data-item-label]]:block`}
          data-testid="mobile-info-sheet"
        >
          {open ? (
            <Item label={zhOnly ? <Zh placement="bottom">抢庄</Zh> : "Teams"} testId="status-teams">
              <span className="text-amber-200">
                {zhOnly ? (
                  <>
                    未定 — 谁先亮 {view.levelRank} 谁做<Zh placement="bottom">庄</Zh> (<Zh placement="bottom">抢庄</Zh>)
                  </>
                ) : (
                  <>
                    Undecided — first {view.levelRank} shown takes the deal (<Zh placement="bottom">抢庄</Zh>)
                  </>
                )}
              </span>
            </Item>
          ) : (
            <Item label={zhOnly ? <Zh placement="bottom">你方</Zh> : "Your team"} testId="status-role">
              {view.defendingTeam === teamOf(view.seat) ? (
                <span className="text-sky-200">{zhOnly ? <Zh placement="bottom">庄家方</Zh> : "Defending"}</span>
              ) : (
                <span className="text-orange-200">{zhOnly ? <Zh placement="bottom">抓分方</Zh> : "Attacking"}</span>
              )}
            </Item>
          )}

          <Item label={zhOnly ? `第${view.roundNumber}局` : `Round ${view.roundNumber}`}>
            <PhaseBadge phase={view.phase} zhOnly={zhOnly} />
          </Item>

          <Item label={zhOnly ? "牌组" : "Mode"}>
            {view.rules.deckMode === "one-deck" ? (
              zhOnly ? (
                <Zh placement="bottom">一副牌</Zh>
              ) : (
                "1 deck"
              )
            ) : zhOnly ? (
              <Zh placement="bottom">两副牌</Zh>
            ) : (
              "2 decks"
            )}
          </Item>

          {/* Phones: the controls that live in the header on desktop. */}
          <div className="flex basis-full flex-wrap items-center gap-2 border-t border-white/10 pt-2.5 sm:hidden">
            <button
              type="button"
              onClick={() => toggleChineseOnly()}
              aria-pressed={zhOnly}
              className={`btn-xs inline-flex items-center rounded-full border px-3 py-1.5 text-xs ${zhOnly ? "border-amber-300/70 bg-amber-400/25 text-amber-100" : "border-white/20"}`}
            >
              {zhOnly ? "纯中文 → 中英" : "中英 → 纯中文"}
            </button>
            {onOpenLastTrick && hasLastTrick && (
              <button type="button" className="btn-xs inline-flex items-center rounded-full border border-white/20 px-3 py-1.5 text-xs" onClick={onOpenLastTrick}>
                <Bi zh="上一轮" en="Last trick" zhOnly={zhOnly} placement="bottom" />
              </button>
            )}
            {onOpenBuriedKitty && hasBuriedKitty && (
              <button type="button" className="btn-xs inline-flex items-center rounded-full border border-white/20 px-3 py-1.5 text-xs" onClick={onOpenBuriedKitty}>
                <Bi zh="看底牌" en="Buried kitty" zhOnly={zhOnly} placement="bottom" />
              </button>
            )}
            {onToggleHistoryEnabled && (
              <button
                type="button"
                className="btn-xs inline-flex items-center rounded-full border border-white/20 px-3 py-1.5 text-xs"
                onClick={() => onToggleHistoryEnabled(!historyEnabled)}
              >
                {zhOnly ? (historyEnabled ? "记录开" : "记录关") : historyEnabled ? "Log: On" : "Log: Off"}
              </button>
            )}
            <div className="ml-auto">
              <CapturedPointsTray view={view} />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 pl-0.5 sm:gap-1.5">
          <button
            type="button"
            onClick={() => setMobileDetails((v) => !v)}
            aria-expanded={mobileDetails}
            aria-label={mobileDetails ? (zhOnly ? "收起" : "Less info") : zhOnly ? "详情" : "More info"}
            className={`btn-xs inline-flex h-7 w-7 items-center justify-center rounded-full border p-0 font-serif text-sm font-bold italic sm:hidden ${
              mobileDetails ? "border-amber-200 bg-amber-300 not-italic text-amber-950" : "border-white/30 bg-white/10 text-white"
            }`}
            data-testid="mobile-info-toggle"
          >
            {mobileDetails ? "×" : "i"}
          </button>
          <button
            type="button"
            onClick={() => toggleChineseOnly()}
            aria-pressed={zhOnly}
            aria-label={zhOnly ? "Show English labels" : "Hide English labels (Chinese only)"}
            title={zhOnly ? "Showing Chinese only — click to show English" : "Hide English labels (Chinese only)"}
            data-testid="zh-only-toggle"
            className={`btn-xs hidden items-center gap-1 rounded-full border px-2 py-1 text-[11px] sm:inline-flex sm:px-2.5 sm:text-xs ${
              zhOnly ? "border-amber-300/70 bg-amber-400/25 text-amber-100" : "border-white/15"
            }`}
          >
            <Zh placement="bottom">{zhOnly ? "纯中文" : "中英"}</Zh>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={!muted}
            aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
            title={muted ? "Sound muted — click to turn on" : "Sound on — click to mute"}
            data-testid="sound-toggle"
            className="btn-xs inline-flex items-center gap-1.5 rounded-full border border-white/15 px-2 py-1 text-[11px] sm:px-2.5 sm:text-xs"
          >
            <SpeakerIcon muted={muted} />
            <span className="hidden sm:inline">
              {zhOnly ? <Zh placement="bottom">{muted ? "静音" : "音效"}</Zh> : muted ? "Muted" : "Sound On"}
            </span>
          </button>
        </div>
      </div>

      {/* Top-right HUD island + floating corner stack (tutorial tips & move history) */}
      <div className="pointer-events-none relative ml-auto flex max-w-full shrink-0 flex-col items-end">
        <div className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1.5 rounded-2xl border border-white/15 bg-black/45 px-1.5 py-1.5 shadow-xl backdrop-blur-md sm:gap-2.5 sm:px-3.5 sm:py-2">
          <div className="flex min-w-[4.5rem] flex-col gap-0.5 rounded-xl bg-amber-300 px-2 py-1 leading-tight text-amber-950 shadow sm:min-w-[9.5rem] sm:gap-1 sm:px-3 sm:py-1.5" data-testid="attack-score">
            <div className="flex items-baseline justify-between gap-2">
              <span className="hidden text-[10px] font-bold uppercase tracking-wide sm:inline">
                {zhOnly ? <Zh placement="bottom">抓分方</Zh> : "Attackers"}
              </span>
              <span className="text-sm font-black leading-none sm:text-base">
                <span key={pts} className={pts > 0 ? "score-bump inline-block" : "inline-block"}>{pts}</span> <span className="text-[11px] font-bold opacity-75 sm:text-xs">/ {base}</span>
              </span>
            </div>
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-amber-950/20" aria-hidden>
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  pts >= base ? "bg-emerald-700" : pts <= view.rules.shutoutMaxAttackScore ? "bg-rose-700" : "bg-amber-900"
                }`}
                style={{ width: `${progressPct}%` }}
              />
              {/* Midpoint tick marks 1x baseAttackScore (halfway to 2x baseAttackScore). */}
              <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-amber-950/55" />
            </div>
            <div className="hidden items-center justify-between gap-2 text-[10px] font-bold text-amber-900/85 sm:flex">
              <span>{tierLabel}</span>
              <span className="opacity-65">{maxBar}</span>
            </div>
          </div>

          <div className="hidden sm:block">
            <CapturedPointsTray view={view} />
          </div>

          {showTools && (
            <div className="flex flex-wrap items-center gap-1.5">
              {onOpenLastTrick && hasLastTrick && (
                <button
                  type="button"
                  className="btn-xs hidden items-center gap-1 rounded-full border border-white/15 px-2.5 py-1 text-xs sm:inline-flex"
                  onClick={onOpenLastTrick}
                  data-testid="last-trick-button"
                >
                  <Bi zh="上一轮" en="Last trick" zhOnly={zhOnly} placement="bottom" />
                </button>
              )}
              {onOpenBuriedKitty && hasBuriedKitty && (
                <button
                  type="button"
                  className="btn-xs hidden items-center gap-1 rounded-full border border-white/15 px-2.5 py-1 text-xs sm:inline-flex"
                  onClick={onOpenBuriedKitty}
                  data-testid="buried-kitty-button"
                >
                  <Bi zh="看底牌" en="Buried kitty" zhOnly={zhOnly} placement="bottom" />
                </button>
              )}
              {onOpenHistory && historyEnabled && (
                <button
                  type="button"
                  aria-label={zhOnly ? "牌局记录" : "Move history"}
                  className={`btn-xs inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs sm:px-2.5 ${
                    historyOpen ? "border-amber-300/60 bg-amber-400/20 text-amber-100" : "border-white/15"
                  }`}
                  onClick={onOpenHistory}
                  aria-expanded={historyOpen}
                  data-testid="history-button"
                >
                  <HistoryIcon />
                  <span className="hidden sm:inline">{zhOnly ? <Zh placement="bottom">牌局记录</Zh> : "History"}</span>
                  {historyCount !== undefined && historyCount > 0 && (
                    <span className="rounded-full bg-white/20 px-1.5 text-[10px] font-bold">{historyCount}</span>
                  )}
                  <span aria-hidden className="text-[10px] opacity-75">
                    {historyOpen ? "▴" : "▾"}
                  </span>
                </button>
              )}
              {onToggleHistoryEnabled && (
                <button
                  type="button"
                  className={`btn-xs hidden items-center gap-1 rounded-full border px-2 py-1 text-[11px] sm:inline-flex ${
                    historyEnabled ? "border-emerald-300/35 text-emerald-100" : "border-white/15 text-white/60"
                  }`}
                  onClick={() => onToggleHistoryEnabled(!historyEnabled)}
                  title={
                    zhOnly
                      ? historyEnabled
                        ? "房主：点击关闭全桌出牌记录"
                        : "房主：点击开启全桌出牌记录"
                      : historyEnabled
                        ? "Host: disable move history for table"
                        : "Host: enable move history for table"
                  }
                  data-testid="host-history-toggle"
                >
                  {zhOnly ? (historyEnabled ? "记录开" : "记录关") : historyEnabled ? "Log: On" : "Log: Off"}
                </button>
              )}
            </div>
          )}
        </div>
        {historyPanel && <div className="pointer-events-auto absolute right-0 top-full z-40 mt-2 w-80">{historyPanel}</div>}
      </div>
    </header>
  );
}

function HistoryIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 sm:hidden" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <path d="M4 5.5h12M4 10h12M4 14.5h8" />
    </svg>
  );
}

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 fill-current" aria-hidden>
      <path d="M9.5 4.2a.75.75 0 0 0-1.25-.56L4.72 6.8H2.75A1.25 1.25 0 0 0 1.5 8.05v3.9c0 .69.56 1.25 1.25 1.25h1.97l3.53 3.16a.75.75 0 0 0 1.25-.56V4.2Z" />
      {muted ? (
        <path d="M13 7.5l4 5m0-5l-4 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      ) : (
        <path
          d="M12.7 7.1a4.2 4.2 0 0 1 0 5.8m2.2-8a7.2 7.2 0 0 1 0 10.2"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
        />
      )}
    </svg>
  );
}
