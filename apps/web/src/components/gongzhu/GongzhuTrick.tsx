import type { CSSProperties, RefObject } from "react";
import { cardWeight, isClover, isPig, winningPlay, type GongzhuPlay } from "@shengji/game-engine/gongzhu";
import type { Seat } from "@shengji/game-engine";
import { signed, weightTone, type TrickOutcome, type TrickStage } from "../../ui/gongzhu";
import { relativePosition } from "../../ui/labels";
import { useChineseOnly } from "../../ui/locale";
import { GongzhuCard } from "./GongzhuCard";

export interface GongzhuTrickProps {
  arenaRef: RefObject<HTMLDivElement | null>;
  me: Seat;
  plays: readonly GongzhuPlay[];
  stage: TrickStage;
  outcome: TrickOutcome;
  /** Where my card left my hand, relative to the arena's centre. */
  myOrigin: { x: number; y: number } | null;
  myTurn: boolean;
  nameOf: (seat: Seat) => string;
}

const EMOJI: Partial<Record<TrickOutcome["kind"], string>> = { pig: "🐷", sheep: "🐑", clover: "🍀", allHearts: "💖" };

/** The table: cards fly in from their player, sit for a beat, then all go to whoever took them. */
export function GongzhuTrick({ arenaRef, me, plays, stage, outcome, myOrigin, myTurn, nameOf }: GongzhuTrickProps) {
  const zhOnly = useChineseOnly();
  const winner = winningPlay(plays)?.seat ?? null;
  const done = stage !== "idle";
  const to = winner !== null ? `gz-to-${relativePosition(me, winner)}` : "";
  const stake = plays.reduce((sum, p) => sum + cardWeight(p.card), 0);
  const doubling = plays.some((p) => isClover(p.card));
  const emoji = EMOJI[outcome.kind];
  const pigFrom = plays.find((p) => isPig(p.card))?.seat;
  const gotcha = outcome.kind === "pig" && pigFrom === me && winner !== me;
  // Good for me: I shed weight, or someone else picked it up.
  const good = winner === me ? outcome.delta <= 0 : outcome.delta >= 0;

  return (
    <div ref={arenaRef} className="gz-arena felt-perspective relative mx-auto h-full w-full" data-testid="trick-area">
      <div
        className={`felt-plane absolute inset-x-0 inset-y-0 sm:inset-y-auto sm:bottom-0 sm:h-[118%] ${myTurn ? "felt-myturn" : ""} ${
          stage === "collect" && outcome.delta !== 0 ? (good ? "felt-win" : "felt-lose") : ""
        }`}
      />

      {!done && (stake !== 0 || doubling) && (
        <div key={`${stake}${doubling}`} className="callout-pop absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" data-testid="table-stake">
          <span className={`rounded-full bg-black/55 px-2.5 py-1 text-sm font-black tabular-nums ${stake === 0 ? "text-violet-300" : weightTone(stake)}`}>
            {stake !== 0 && signed(stake)}
            {doubling && " ×2"}
          </span>
        </div>
      )}

      {plays.map(({ seat, card }, i) => {
        const position = relativePosition(me, seat);
        const origin = (seat === me && myOrigin ? { "--ox": `${myOrigin.x}px`, "--oy": `${myOrigin.y}px`, "--os": 1.1 } : {}) as CSSProperties;
        return (
          <div
            key={card.id}
            className={`gz-played gz-at-${position} ${stage === "collect" ? `gz-collect ${to}` : ""}`}
            style={{ ...origin, "--i": i, zIndex: seat === winner ? 12 : i } as CSSProperties}
            data-testid={`trick-${seat}`}
          >
            <GongzhuCard card={card} highlight={seat === winner && plays.length > 1} dimmed={done && seat !== winner && outcome.kind === "quiet"} />
          </div>
        );
      })}

      {done && winner !== null && outcome.kind !== "quiet" && (
        <div className={`gz-callout ${stage === "collect" ? `gz-collect ${to}` : ""}`} role="status" data-testid="trick-callout">
          {emoji && <span className={`trick-burst ${good ? "" : "trick-burst-cool"}`} aria-hidden />}
          {emoji && <span className="gz-emoji">{emoji}</span>}
          <span className={`whitespace-nowrap rounded-full px-3 py-1 text-sm font-black shadow-lg sm:text-base ${
              gotcha ? "bg-amber-300 text-amber-950" : outcome.delta > 0 ? "bg-rose-600 text-white" : "bg-emerald-300 text-emerald-950"
            }`}
          >
            {calloutText(outcome, winner === me, gotcha, nameOf(winner), zhOnly)}
          </span>
        </div>
      )}
    </div>
  );
}

function calloutText({ kind, delta }: TrickOutcome, mine: boolean, gotcha: boolean, name: string, zhOnly: boolean): string {
  const who = mine ? (zhOnly ? "你" : "You") : name;
  const tail = delta === 0 ? "" : ` ${signed(delta)}`;
  switch (kind) {
    case "pig":
      if (gotcha) return zhOnly ? `猪送给${name}了！${tail}` : `Your pig hits ${name}!${tail}`;
      return zhOnly ? `${who}被拱了！${tail}` : `${who} caught the pig${tail}`;
    case "sheep":
      return zhOnly ? `${who}牵到羊！${tail}` : `${who} got the sheep${tail}`;
    case "clover":
      return zhOnly ? `${who}拿到草花10${tail}` : `${who} took the clover${tail}`;
    case "allHearts":
      return zhOnly ? `${who}全红！${tail}` : `${who} took every heart!${tail}`;
    default:
      return `${who}${tail}`;
  }
}
