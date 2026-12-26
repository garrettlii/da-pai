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
import { CardBack } from "./PlayingCard";
import { playerDisplayName, relativePosition } from "../ui/labels";
import { useChineseOnly } from "../ui/locale";
import { useMediaQuery } from "../ui/useMediaQuery";
import { Felt, TrickResult, TrickSlot, useTrickResolution } from "./TrickParts";
import { Bi, Zh } from "./Zh";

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
/** `tutorial` adds teaching tags (lead, current winner, throw/ruff/tractor); real games leave the cards to speak for themselves. */
export function TrickArea({ view, meta, tutorial = false }: { view: PlayerGameView; meta?: TableMeta; tutorial?: boolean }) {
  const zhOnly = useChineseOnly();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const current = view.currentTrick;
  const completedCount = view.completedTricks.length;
  const last = view.completedTricks.at(-1) ?? null;

  const resolutionStage = useTrickResolution(completedCount, (current?.plays.length ?? 0) > 0);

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
  const myTurn = view.turn === view.seat && (view.phase === "PLAYING" || view.phase === "DEALER_BURY");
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
    <Felt myTurn={myTurn} flash={celebrating ? (myTeamWon ? "win" : "lose") : null} thumping={thumping}>
      {showKittyStack && kittyStackCount > 0 ? (
        <div
          className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-1"
          aria-label={zhOnly ? `底牌 ${view.rules.kittySize} 张` : `Kitty ${view.rules.kittySize} cards`}
        >
          <div className="flex items-center">
            {Array.from({ length: kittyStackCount }, (_, i) => (
              <CardBack
                key={i}
                size="md"
                className={`shadow-[1px_1px_0_rgba(255,255,255,0.5),2px_3px_6px_rgba(0,0,0,0.5)] ${i === 0 ? "" : "-ml-11 sm:-ml-[3.9rem]"}`}
              />
            ))}
          </div>
          <span className="whitespace-nowrap rounded-full bg-black/50 px-3 py-1 text-xs font-semibold text-amber-100/95 shadow-xs backdrop-blur-xs sm:text-sm">
            <Bi zh="底牌" en="Kitty" zhOnly={zhOnly} /> ×{view.rules.kittySize}
          </span>
        </div>
      ) : null}

      {!showingLast && activePoints > 0 && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-20 hidden -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border border-amber-300/40 bg-amber-400/20 px-2.5 py-0.5 text-xs font-bold text-amber-100 shadow-sm backdrop-blur-xs sm:block">
          {zhOnly ? `桌上: +${activePoints} 分` : `Table: +${activePoints} pts`}
        </div>
      )}

      {showResolution && (
        <TrickResult
          resultKey={completedCount}
          points={last.attackersWon && last.points > 0 ? `+${last.points} ${zhOnly ? "分" : "pts"}` : null}
          tone={myTeamWon ? "win" : "lose"}
          celebrating={celebrating}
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
        </TrickResult>
      )}

      {plays.map((play, playIndex) => {
        const position = relativePosition(view.seat, play.seat);
        const isWinner = winner === play.seat;
        const isLeading = !showingLast && leadingSeat === play.seat;
        const isLeadPlay = playIndex === 0;
        const specialTag = getSpecialTag(play, playIndex, lead, ctx, view.rules);

        return (
          <TrickSlot
            key={play.seat}
            position={position}
            testId={`trick-${play.seat}`}
            cards={play.cards}
            isWinner={isWinner}
            sweepTo={sweeping && !isWinner ? winnerPosition : null}
            celebrating={celebrating}
            cool={!myTeamWon}
            ring={!showingLast}
            dimmed={showResolution && !sweeping && !isWinner}
            frameClass={isLeading && tutorial ? "rounded-lg ring-2 ring-amber-300/80 ring-offset-1 ring-offset-emerald-950/40" : ""}
            highlight={(card) => (forcedIds.has(card.id) ? "forced" : null)}
            isLevel={(card) => isLevelCard(card, view.levelRank)}
            tag={
              tutorial && (specialTag || isLeading || (!showingLast && isLeadPlay)) && (
                // One tag at most (play type, else current winner, else lead), floating above the cards so it never
                // widens the slot; side seats anchor it to the inner edge so it stays on screen.
                <span
                  className={`pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-extrabold shadow-xs ${
                    position === "left" ? "left-0" : position === "right" ? "right-0" : "left-1/2 -translate-x-1/2"
                  } ${specialTag ? "callout-pop bg-sky-300 text-sky-950" : isLeading ? "bg-amber-400/90 text-amber-950" : "bg-white/20 text-white"}`}
                >
                  {specialTag ? (
                    <Bi zh={specialTag.zh} en={specialTag.en} zhOnly={zhOnly} />
                  ) : isLeading ? (
                    <Bi zh="最大" en="Winning" zhOnly={zhOnly} order="zh-first" sep=" · " />
                  ) : (
                    <Bi zh="首家" en="Lead" zhOnly={zhOnly} order="zh-first" sep=" · " />
                  )}
                </span>
              )
            }
          />
        );
      })}
    </Felt>
  );
}
