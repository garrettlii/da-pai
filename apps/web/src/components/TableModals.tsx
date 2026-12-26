import { useEffect, useRef, type ReactNode } from "react";
import { getEffectiveSuit, isLevelCard, sortCardsForDisplay, totalPoints, type PlayerGameView, type Seat } from "@shengji/game-engine";
import type { TableMeta } from "@shengji/shared";
import type { LogEntry, Tone } from "../ui/events";
import { playerDisplayName } from "../ui/labels";
import { useChineseOnly } from "../ui/locale";
import { PlayingCard } from "./PlayingCard";
import { Bi, Zh } from "./Zh";

const TONE_CLASS: Record<Tone, string> = {
  info: "text-white/85",
  good: "text-emerald-200",
  warn: "text-amber-200",
  bad: "text-rose-300",
};

interface ModalShellProps {
  title: ReactNode;
  ariaLabel: string;
  testId: string;
  onClose: () => void;
  children: ReactNode;
}

export function ModalShell({ title, ariaLabel, testId, onClose, children }: ModalShellProps) {
  const zhOnly = useChineseOnly();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      data-testid={testId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-900/95 text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 className="text-base font-bold">{title}</h2>
          <button type="button" className="btn-xs px-2.5 py-1 text-xs" onClick={onClose} aria-label={`Close ${ariaLabel}`}>
            {zhOnly ? <Zh placement="bottom">关闭</Zh> : "Close"}
          </button>
        </div>
        <div className="overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

export interface LastTrickModalProps {
  view: PlayerGameView;
  meta?: TableMeta;
  onClose: () => void;
}

export function LastTrickModal({ view, meta, onClose }: LastTrickModalProps) {
  const zhOnly = useChineseOnly();
  const last = view.completedTricks.at(-1);
  if (!last) return null;

  const ctx = { levelRank: view.levelRank, trumpSuit: view.trumpSuit };
  const nameOf = (seat: Seat) => (seat === view.seat ? (zhOnly ? "你" : "You") : playerDisplayName(meta, seat, zhOnly));
  const trickNumber = view.completedTricks.length;

  return (
    <ModalShell
      title={
        zhOnly ? (
          <>
            <Zh placement="bottom">上一轮</Zh> · 第{trickNumber}轮
          </>
        ) : (
          <>
            Last trick · #{trickNumber} (<Zh placement="bottom">上一轮</Zh>)
          </>
        )
      }
      ariaLabel="Last trick"
      testId="last-trick-modal"
      onClose={onClose}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-2 text-sm">
        <span>
          {zhOnly ? "胜出" : "Winner"}: <strong className="text-amber-300">{nameOf(last.winner)}</strong>
        </span>
        <span className={last.points > 0 ? (last.attackersWon ? "font-semibold text-amber-200" : "font-semibold text-emerald-200") : "text-white/70"}>
          {zhOnly
            ? last.points > 0
              ? `${last.points}分（${last.attackersWon ? "抓分方得分" : "庄家保分"}）`
              : "0分"
            : last.points > 0
              ? `${last.points} pts (${last.attackersWon ? "to attackers" : "defended"})`
              : "0 pts"}
        </span>
      </div>

      <div className="space-y-3">
        {last.plays.map((play, idx) => {
          const isWinner = play.seat === last.winner;
          const isLeader = idx === 0;
          return (
            <div
              key={play.seat}
              className={`flex flex-col gap-1.5 rounded-xl p-2.5 ${isWinner ? "border border-amber-400/50 bg-amber-400/10" : "bg-white/5"}`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">
                  {nameOf(play.seat)}
                  {isLeader && (
                    <span className="ml-1.5 rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-medium text-white/80">
                      <Bi zh="首家" en="Lead" zhOnly={zhOnly} order="zh-first" />
                    </span>
                  )}
                </span>
                {isWinner && (
                  <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                    {zhOnly ? <Zh>胜出</Zh> : "Winner"}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {play.cards.map((card) => (
                  <PlayingCard
                    key={card.id}
                    card={card}
                    size="sm"
                    trumpMark={getEffectiveSuit(card, ctx) === "trump"}
                    isLevel={isLevelCard(card, view.levelRank)}
                    highlight={isWinner ? "winner" : null}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </ModalShell>
  );
}

export interface BuriedKittyModalProps {
  view: PlayerGameView;
  onClose: () => void;
}

export function BuriedKittyModal({ view, onClose }: BuriedKittyModalProps) {
  const zhOnly = useChineseOnly();
  if (!view.buried || view.buried.length === 0) return null;
  const ctx = { levelRank: view.levelRank, trumpSuit: view.trumpSuit };
  const sorted = sortCardsForDisplay(view.buried, ctx);
  const pts = totalPoints(view.buried);
  const mult = view.rules.kittyPointMultiplier;

  return (
    <ModalShell
      title={<Bi zh="底牌" en="Buried kitty" zhOnly={zhOnly} sep=" · " />}
      ariaLabel="Buried kitty"
      testId="buried-kitty-modal"
      onClose={onClose}
    >
      <div className="flex flex-wrap gap-2">
        {sorted.map((card) => (
          <PlayingCard
            key={card.id}
            card={card}
            size="sm"
            trumpMark={getEffectiveSuit(card, ctx) === "trump"}
            isLevel={isLevelCard(card, view.levelRank)}
            isKitty
          />
        ))}
      </div>
      <div className="mt-4 space-y-1.5 rounded-xl bg-white/5 p-3 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-white/75">{zhOnly ? "底牌分数" : "Buried points"}</span>
          <strong className="text-amber-300">
            {pts} {zhOnly ? "分" : "pts"}
          </strong>
        </div>
        <p className="text-xs text-white/75">
          {zhOnly ? (
            <>
              <Zh>抠底</Zh>提示：若<Zh>抓分方</Zh>赢下末轮，底牌分 ×{mult}
              {pts > 0 ? ` (+${pts * mult}分)` : ""}。
            </>
          ) : (
            <>
              <Zh>抠底</Zh> reminder: if attackers win the final trick, buried point cards count ×{mult}
              {pts > 0 ? ` (+${pts * mult} pts)` : ""}.
            </>
          )}
        </p>
      </div>
    </ModalShell>
  );
}

export interface HistoryDrawerProps {
  entries: LogEntry[];
  onClose: () => void;
}

export function HistoryDrawer({ entries, onClose }: HistoryDrawerProps) {
  const zhOnly = useChineseOnly();
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [entries]);

  return (
    <ModalShell
      title={zhOnly ? <Zh placement="bottom">牌局记录</Zh> : "Game history"}
      ariaLabel="Game history"
      testId="history-drawer"
      onClose={onClose}
    >
      <div className="space-y-1.5 text-sm" aria-live="polite">
        {entries.length === 0 ? (
          <p className="text-white/60">{zhOnly ? "暂无记录。" : "No events yet."}</p>
        ) : (
          entries.map((entry) => (
            <div key={entry.id} className={TONE_CLASS[entry.tone]}>
              {zhOnly ? entry.zhText : entry.text}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>
    </ModalShell>
  );
}
