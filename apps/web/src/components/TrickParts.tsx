/** The trick on the felt, shared by both games: where cards land, how they arrive, and how a finished trick resolves. */
import { useEffect, useState, type ReactNode } from "react";
import type { Card } from "@shengji/game-engine";
import type { RelativePosition } from "../ui/labels";
import { useMediaQuery } from "../ui/useMediaQuery";
import { PlayingCard } from "./PlayingCard";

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

export type ResolutionStage = "beat" | "sweep" | "settled";

/** A finished trick rests a beat, sweeps toward its winner, then settles as the last trick until someone leads. */
export function useTrickResolution(completedCount: number, nextTrickStarted: boolean): ResolutionStage {
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [prevCompletedCount, setPrevCompletedCount] = useState(completedCount);
  const [stage, setStage] = useState<ResolutionStage>("settled");

  if (completedCount !== prevCompletedCount) {
    setPrevCompletedCount(completedCount);
    setStage(completedCount > prevCompletedCount && !reducedMotion ? "beat" : "settled");
  }
  if (stage !== "settled" && nextTrickStarted) setStage("settled");

  useEffect(() => {
    if (stage === "settled") return;
    const timer = setTimeout(() => setStage(stage === "beat" ? "sweep" : "settled"), 550);
    return () => clearTimeout(timer);
  }, [stage, completedCount]);

  return stage;
}

/** The table itself. `flash` celebrates (win) or stings (lose) once, during the sweep. */
export function Felt({ myTurn, flash, thumping = false, children }: { myTurn: boolean; flash: "win" | "lose" | null; thumping?: boolean; children: ReactNode }) {
  return (
    <div
      className={`felt-perspective relative mx-auto flex h-[min(15rem,100cqh)] w-full max-w-[23.5rem] shrink-0 items-center justify-center sm:h-[min(44rem,calc(100cqh-2.5rem))] sm:max-w-none ${
        thumping ? "table-thump" : ""
      }`}
      data-testid="trick-area"
    >
      <div className={`felt-plane relative h-full w-full sm:absolute sm:inset-x-0 sm:bottom-0 sm:h-[132%] ${myTurn ? "felt-myturn" : ""} ${flash ? `felt-${flash}` : ""}`}>
        {children}
      </div>
    </div>
  );
}

/** Centre of the felt after a trick: points floating up, and who took it. `tone` null keeps the pill neutral. */
export function TrickResult({ resultKey, points, tone, celebrating, children }: { resultKey: number; points: string | null; tone: "win" | "lose" | null; celebrating: boolean; children: ReactNode }) {
  return (
    <div className="absolute left-1/2 top-[45%] z-20 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1">
      {points && (
        <span
          key={`pts-${resultKey}`}
          className="float-points pointer-events-none whitespace-nowrap rounded-full bg-amber-300 px-4 py-1 text-lg font-black text-amber-950 shadow-[0_0_24px_rgba(252,211,77,0.8)] sm:text-2xl"
        >
          {points}
        </span>
      )}
      <div
        className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold shadow-md backdrop-blur-xs ${
          celebrating && tone
            ? `trick-win-pop text-sm font-extrabold sm:text-base ${tone === "win" ? "bg-emerald-400/90 text-emerald-950" : "bg-rose-500/85 text-white"}`
            : "bg-black/50 text-white/95"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

export interface TrickSlotProps {
  position: RelativePosition;
  testId: string;
  cards: readonly Card[];
  isWinner: boolean;
  /** Set while the trick sweeps to someone else. */
  sweepTo: RelativePosition | null;
  celebrating: boolean;
  /** Cool burst: the trick went somewhere the viewer does not like. */
  cool: boolean;
  /** Freshly played cards ring as they land; a finished trick does not. */
  ring: boolean;
  dimmed: boolean;
  /** Extra frame around the cards. */
  frameClass?: string;
  highlight?: (card: Card) => "winner" | "forced" | null;
  isLevel?: (card: Card) => boolean;
  showPoints?: boolean;
  /** Floating tag above the cards. */
  tag?: ReactNode;
}

/** One player's cards in the trick. */
export function TrickSlot({ position, testId, cards, isWinner, sweepTo, celebrating, cool, ring, dimmed, frameClass = "", highlight, isLevel, showPoints, tag }: TrickSlotProps) {
  return (
    <div className={SLOT_WRAPPER_CLASS[position]}>
      <div className={`${ENTER_CLASS[position]} pointer-events-auto relative flex flex-col items-center gap-0.5 sm:gap-1`} data-testid={testId}>
        {tag}
        <div className={`relative flex ${sweepTo ? SWEEP_CLASS[sweepTo] : ""} ${isWinner && celebrating ? "winner-glow" : ""} ${frameClass}`}>
          {/* Landing shockwave on each new play; a gold burst behind the trick winner. */}
          {ring && <span className="play-ring" aria-hidden />}
          {isWinner && celebrating && <span className={`trick-burst ${cool ? "trick-burst-cool" : ""}`} aria-hidden />}
          {cards.map((card, i) => (
            <PlayingCard
              key={card.id}
              card={card}
              size="trick"
              className={`${i === 0 ? "" : "-ml-6 sm:-ml-11"} shadow-[0_12px_26px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.72)]`}
              isLevel={isLevel?.(card)}
              highlight={isWinner ? "winner" : (highlight?.(card) ?? null)}
              showPoints={showPoints}
              dimmed={dimmed}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
