import { useEffect, useState } from "react";
import {
  analyzeLead,
  determineTrickWinner,
  isLevelCard,
  isTractor,
  responseKey,
  teamOf,
  totalPoints,
  type LeadAnalysis,
  type PlayerGameView,
  type RuleSet,
  type Seat,
  type TrickPlay,
} from "@shengji/game-engine";
import type { TableMeta } from "@shengji/shared";
import { CardBack, PlayingCard } from "./PlayingCard";
import { playerDisplayName, relativePosition, type RelativePosition } from "../ui/labels";
import { useChineseOnly } from "../ui/locale";
import { useMediaQuery } from "../ui/useMediaQuery";
import { Bi, Zh } from "./Zh";

const SLOT_WRAPPER_CLASS: Record<RelativePosition, string> = {
  bottom: "pointer-events-none absolute inset-x-0 bottom-1.5 z-10 flex justify-center sm:bottom-3",
  top: "pointer-events-none absolute inset-x-0 top-1.5 z-10 flex justify-center sm:top-3",
  left: "pointer-events-none absolute inset-y-0 left-2.5 z-10 flex items-center sm:left-8",
  right: "pointer-events-none absolute inset-y-0 right-2.5 z-10 flex items-center sm:right-8",
};

const ENTER_CLASS: Record<RelativePosition, string> = {
  bottom: "trick-enter-bottom",
  top: "trick-enter-top",
  left: "trick-enter-left",
  right: "trick-enter-right",
};

const SWEEP_CLASS: Record<RelativePosition, string> = {
  bottom: "trick-sweep-bottom",
  top: "trick-sweep-top",
  left: "trick-sweep-left",
  right: "trick-sweep-right",
};

type ResolutionStage = "beat" | "sweep" | "settled";

function getSpecialTag(
  play: TrickPlay,
  playIndex: number,
  lead: LeadAnalysis | null,
  ctx: { levelRank: PlayerGameView["levelRank"]; trumpSuit: PlayerGameView["trumpSuit"] },
  rules: RuleSet,
): { zh: string; en: string } | null {
  if (!lead) return null;
  if (playIndex === 0) {
    if (lead.kind === "tractor") return { zh: "拖拉机", en: "Tractor" };
    if (lead.kind === "throw") return { zh: "甩牌", en: "Throw" };
    return null;
  }
  const rKey = lead.suit !== "trump" ? responseKey(play.cards, lead, ctx, rules) : null;
  if (rKey?.trump) return { zh: "毙", en: "Ruff" };
  if (isTractor(play.cards, ctx, rules)) return { zh: "拖拉机", en: "Tractor" };
  return null;
}

/** Center of the table: the current trick, or the last completed trick between tricks. */
export function TrickArea({ view, meta }: { view: PlayerGameView; meta?: TableMeta }) {
  const zhOnly = useChineseOnly();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const current = view.currentTrick;
  const completedCount = view.completedTricks.length;
  const last = view.completedTricks.at(-1) ?? null;

  const [prevCompletedCount, setPrevCompletedCount] = useState(completedCount);
  const [resolutionStage, setResolutionStage] = useState<ResolutionStage>("settled");

  if (completedCount !== prevCompletedCount) {
    setPrevCompletedCount(completedCount);
    if (completedCount > prevCompletedCount && !reducedMotion) {
      setResolutionStage("beat");
    } else {
      setResolutionStage("settled");
    }
  }
  if (resolutionStage !== "settled" && current && current.plays.length > 0) {
    setResolutionStage("settled");
  }

  useEffect(() => {
    if (resolutionStage === "settled") return;
    const nextStage: ResolutionStage = resolutionStage === "beat" ? "sweep" : "settled";
    const timer = setTimeout(() => setResolutionStage(nextStage), 550);
    return () => clearTimeout(timer);
  }, [resolutionStage, completedCount]);

  const showingLast =
    (!current || current.plays.length === 0) &&
    last !== null &&
    (view.phase === "PLAYING" || view.phase === "ROUND_SCORING" || view.phase === "MATCH_COMPLETE");
  const showResolution = showingLast && resolutionStage !== "beat";
  const sweeping = showResolution && resolutionStage === "sweep" && !reducedMotion;
  const plays: TrickPlay[] = showingLast ? last.plays : (current?.plays ?? []);
  const winner: Seat | null = showResolution ? last.winner : null;
  const winnerPosition = winner !== null ? relativePosition(view.seat, winner) : null;
  const myTeamWon = winner !== null && teamOf(winner) === teamOf(view.seat);
  // The celebration plays once, during the sweep; the settled view stays calm.
  const celebrating = showResolution && resolutionStage === "sweep";
  const failure = view.lastThrowFailure;
  const forcedIds = new Set(failure && current?.plays[0]?.seat === failure.seat ? failure.forced.map((c) => c.id) : []);

  const ctx = { levelRank: view.levelRank, trumpSuit: view.trumpSuit };
  const leadPlay = plays[0];
  const leadAnalysis = leadPlay ? analyzeLead(leadPlay.cards, ctx, view.rules) : null;
  const lead = leadAnalysis && leadAnalysis.ok ? leadAnalysis.lead : null;

  let leadingSeat: Seat | null = null;
  if (!showingLast && plays.length > 0 && lead) {
    try {
      const idx = determineTrickWinner(plays, ctx, view.rules);
      leadingSeat = plays[idx]?.seat ?? null;
    } catch {
      leadingSeat = null;
    }
  }

  const latestIndex = plays.length - 1;
  const latestPlay = latestIndex >= 0 ? plays[latestIndex] : undefined;
  const latestSpecialTag = latestPlay ? getSpecialTag(latestPlay, latestIndex, lead, ctx, view.rules) : null;
  const trickNumber = showingLast ? completedCount : completedCount + 1;
  const specialPlayId =
    latestPlay && latestSpecialTag ? `${view.roundNumber}-${trickNumber}-${latestIndex}-${latestPlay.seat}` : null;

  const [prevSpecialPlayId, setPrevSpecialPlayId] = useState<string | null>(specialPlayId);
  const [thumping, setThumping] = useState(false);

  if (specialPlayId !== prevSpecialPlayId) {
    setPrevSpecialPlayId(specialPlayId);
    if (specialPlayId && !reducedMotion) {
      setThumping(true);
    }
  }

  useEffect(() => {
    if (!thumping) return;
    const timer = setTimeout(() => setThumping(false), 200);
    return () => clearTimeout(timer);
  }, [thumping, specialPlayId]);

  const activePoints = !showingLast && plays.length > 0 ? totalPoints(plays.flatMap((p) => p.cards)) : 0;
  const showKittyStack =
    view.phase === "DEALING_AND_DECLARING" ||
    view.phase === "TRUMP_FINALIZATION" ||
    (view.phase === "KITTY_TRUMP_REVEAL" && view.revealedKitty.length < view.rules.kittySize);
  const remainingKitty =
    view.phase === "KITTY_TRUMP_REVEAL" ? Math.max(0, view.rules.kittySize - view.revealedKitty.length) : view.rules.kittySize;
  const kittyStackCount = Math.min(4, remainingKitty);

  return (
    <div
      className={`felt-perspective relative mx-auto flex h-[max(11rem,min(15rem,100cqh))] w-full max-w-[23.5rem] shrink-0 items-center justify-center sm:h-[min(26rem,100cqh)] sm:max-w-[44rem] ${
        thumping ? "table-thump" : ""
      }`}
      data-testid="trick-area"
    >
      <div className={`felt-plane relative h-full w-full ${celebrating ? (myTeamWon ? "felt-win" : "felt-lose") : ""}`}>
        {showKittyStack && kittyStackCount > 0 ? (
          <div
            className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1"
            aria-label={zhOnly ? `底牌 ${view.rules.kittySize} 张` : `Kitty ${view.rules.kittySize} cards`}
          >
            <div className="flex items-center">
              {Array.from({ length: kittyStackCount }, (_, i) => (
                <CardBack
                  key={i}
                  size="xs"
                  className={`shadow-[1px_1px_0_rgba(255,255,255,0.5),2px_3px_6px_rgba(0,0,0,0.5)] ${i === 0 ? "" : "-ml-6"}`}
                />
              ))}
            </div>
            <span className="whitespace-nowrap rounded-full bg-black/50 px-2 py-0.5 text-[11px] font-semibold text-amber-100/95 shadow-xs backdrop-blur-xs">
              <Bi zh="底牌" en="Kitty" zhOnly={zhOnly} /> ×{view.rules.kittySize}
            </span>
          </div>
        ) : (
          /* Inlaid felt compass ring with counter-clockwise play cue */
          <div
            className="pointer-events-none absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-emerald-200/15 bg-emerald-950/15 shadow-inner sm:h-16 sm:w-16"
            aria-hidden
          >
            <span className="text-base font-light text-emerald-100/30 sm:text-xl" title={zhOnly ? "逆时针出牌" : "Counter-clockwise play"}>
              ↺
            </span>
          </div>
        )}

        {showResolution && (
          <div className="absolute left-1/2 top-[45%] z-20 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1">
            {last.attackersWon && last.points > 0 && (
              <span
                key={`pts-${completedCount}`}
                className="float-points pointer-events-none rounded-full bg-amber-300 px-4 py-1 text-lg font-black text-amber-950 shadow-[0_0_24px_rgba(252,211,77,0.8)] sm:text-2xl"
              >
                +{last.points} {zhOnly ? "分" : "pts"}
              </span>
            )}
            <div
              className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold shadow-md backdrop-blur-xs ${
                celebrating
                  ? `trick-win-pop text-sm font-extrabold sm:text-base ${myTeamWon ? "bg-emerald-400/90 text-emerald-950" : "bg-rose-500/85 text-white"}`
                  : "bg-black/50 text-white/95"
              }`}
            >
              {zhOnly ? (
                <>
                  <Zh>上一轮</Zh> · {playerDisplayName(meta, last.winner, true)} <Zh>胜出</Zh>
                  {last.points > 0 ? ` (${last.points}分)` : ""}
                </>
              ) : (
                <>
                  Last trick · {playerDisplayName(meta, last.winner, false)} won{last.points > 0 ? ` (${last.points} pts)` : ""}
                </>
              )}
            </div>
          </div>
        )}

        {!showingLast && activePoints > 0 && (
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border border-amber-300/40 bg-amber-400/20 px-2.5 py-0.5 text-xs font-bold text-amber-100 shadow-sm backdrop-blur-xs">
            {zhOnly ? `桌上: +${activePoints} 分` : `Table: +${activePoints} pts`}
          </div>
        )}

        {plays.map((play, playIndex) => {
          const position = relativePosition(view.seat, play.seat);
          const isWinner = winner === play.seat;
          const isLeading = !showingLast && leadingSeat === play.seat;
          const isLeadPlay = playIndex === 0;
          const specialTag = getSpecialTag(play, playIndex, lead, ctx, view.rules);
          const sweepClass = sweeping && !isWinner && winnerPosition ? SWEEP_CLASS[winnerPosition] : "";

          return (
            <div key={play.seat} className={SLOT_WRAPPER_CLASS[position]}>
              <div className={`${ENTER_CLASS[position]} pointer-events-auto flex flex-col items-center gap-0.5 sm:gap-1`} data-testid={`trick-${play.seat}`}>
              <div className="flex flex-wrap items-center justify-center gap-1">
                {!showingLast && isLeadPlay && (
                  <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-xs">
                    <Bi zh="首家" en="Lead" zhOnly={zhOnly} order="zh-first" sep=" · " />
                  </span>
                )}
                {isLeading && (
                  <span className="rounded bg-amber-400/90 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-amber-950 shadow-xs">
                    <Bi zh="最大" en="Leading" zhOnly={zhOnly} order="zh-first" sep=" · " />
                  </span>
                )}
                {specialTag && (
                  <span className="callout-pop rounded bg-sky-300 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-950 shadow-xs">
                    <Bi zh={specialTag.zh} en={specialTag.en} zhOnly={zhOnly} />
                  </span>
                )}
              </div>
              <div
                className={`relative flex ${sweepClass} ${isWinner && celebrating ? "winner-glow" : ""} ${
                  isLeading ? "rounded-lg ring-2 ring-amber-300/80 ring-offset-1 ring-offset-emerald-950/40" : ""
                }`}
              >
                {/* Landing shockwave on each new play; a gold burst behind the trick winner. */}
                {!showingLast && <span className="play-ring" aria-hidden />}
                {isWinner && celebrating && <span className={`trick-burst ${myTeamWon ? "" : "trick-burst-cool"}`} aria-hidden />}
                {play.cards.map((card, i) => (
                  <PlayingCard
                    key={card.id}
                    card={card}
                    size="trick"
                    className={`${i === 0 ? "" : "-ml-6 sm:-ml-11"} shadow-[0_12px_26px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.72)]`}
                    isLevel={isLevelCard(card, view.levelRank)}
                    highlight={isWinner ? "winner" : forcedIds.has(card.id) ? "forced" : null}
                    dimmed={showResolution && !sweeping && !isWinner}
                  />
                ))}
              </div>
              <span
                className={`rounded px-2 py-0.5 text-xs shadow-xs backdrop-blur-xs ${
                  isWinner ? "callout-pop bg-amber-300 font-extrabold text-amber-950" : "bg-black/40 font-medium text-white"
                }`}
              >
                {isWinner && "👑 "}
                {playerDisplayName(meta, play.seat, zhOnly)}
              </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
