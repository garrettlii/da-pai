import type { StandardCard } from "@shengji/game-engine";
import { scorePile } from "@shengji/game-engine/gongzhu";
import type { SeatInfo } from "@shengji/shared";
import { signed, sortGongzhuHand, weightTone } from "../../ui/gongzhu";
import { cardText } from "../../ui/labels";
import { useChineseOnly } from "../../ui/locale";
import { PlayerAvatar } from "../Avatar";
import { ReactionBubble, type ActiveReaction } from "../ReactionMenu";

export interface GongzhuSeatProps {
  info: SeatInfo;
  name: string;
  /** Scoring cards taken this round. */
  pile: readonly StandardCard[];
  /** Running total before this round. */
  total: number;
  isTurn: boolean;
  /** Lowest total so far: winning. */
  leading: boolean;
  /** The pig is landing here right now. */
  hit: boolean;
  reaction: ActiveReaction | null;
  mine?: boolean;
}

/** A player: face, running total, and what they have picked up this round. */
export function GongzhuSeat({ info, name, pile, total, isTurn, leading, hit, reaction, mine = false }: GongzhuSeatProps) {
  const zhOnly = useChineseOnly();
  const score = scorePile(pile);
  const offline = !info.connected;
  const hearts = sortGongzhuHand(pile.filter((c) => c.suit === "hearts"));
  const taken = sortGongzhuHand(pile).map((c) => cardText(c, zhOnly)).join(", ");
  return (
    <div
      className={`relative flex min-w-0 max-w-full flex-col gap-1 rounded-2xl border px-2 py-1.5 shadow-lg [@media(max-height:600px)]:gap-0.5 [@media(max-height:600px)]:py-1 ${mine ? "" : "w-full sm:w-44"} ${
        isTurn ? "turn-pulse border-amber-300/70 bg-amber-950/70" : "border-white/15 bg-black/50"
      } ${hit ? "gz-hit" : ""}`}
      data-testid={mine ? "your-seat-plaque" : `seat-${info.seat}`}
      aria-label={`${name}, total ${total}, this round ${score.total}${taken && `, took ${taken}`}${isTurn ? ", their turn" : ""}${offline ? ", disconnected" : ""}`}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <span className="relative flex shrink-0">
          <PlayerAvatar avatar={info.avatar} isBot={info.isBot} className={`h-9 w-9 sm:h-11 sm:w-11 [@media(max-height:600px)]:h-7 [@media(max-height:600px)]:w-7 ${offline ? "opacity-50 grayscale" : ""}`} />
          {leading && (
            <span className="absolute -left-1 -top-2 -rotate-12 text-sm" title={zhOnly ? "领先" : "In the lead"} aria-hidden>
              👑
            </span>
          )}
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-xs font-semibold text-white sm:text-sm">{name}</span>
          <span className="block text-[11px] tabular-nums text-white/65">
            {zhOnly ? "总分" : "Total"} <strong className="text-white/90">{signed(total)}</strong>
          </span>
        </span>
        {reaction && (
          <span className={`pointer-events-none absolute left-1/2 z-40 -translate-x-1/2 ${mine ? "bottom-full" : "top-full"}`}>
            <ReactionBubble reaction={reaction} />
          </span>
        )}
      </div>
      <div className="flex min-h-5 min-w-0 items-center gap-1 text-xs font-bold leading-5 max-[350px]:gap-0">
        <span key={score.total} className={`gz-bump mr-auto tabular-nums ${weightTone(score.total)}`} data-testid={`round-score-${info.seat}`}>
          {pile.length > 0 && signed(score.total)}
        </span>
        {score.pig && <span className="callout-pop">🐷</span>}
        {score.sheep && <span className="callout-pop">🐑</span>}
        {score.clover && <span className="callout-pop rounded bg-violet-600 px-1 text-[10px] leading-4 text-white">{score.clover === "double" ? "×2" : "🍀"}</span>}
      </div>
      {/* Taken hearts lie face up for everyone. The line keeps its height so the table never jumps. */}
      <div className="-mx-1.5 flex h-4 min-w-0" data-testid={`hearts-${info.seat}`}>
        {hearts.length > 0 && (
          <span className={`flex items-center rounded bg-white font-bold leading-4 text-red-600 ${hearts.length > 9 ? "gap-px px-0.5 text-[9px] tracking-tighter max-[350px]:gap-0 max-[350px]:text-[8px] sm:text-[11px]" : hearts.length > 6 ? "gap-0.5 px-1 text-[10px] tracking-tighter sm:text-[11px]" : "gap-[3px] px-1 text-[11px]"}`}>
            <span>♥</span>
            {hearts.map((c) => (
              <span key={c.id} className="callout-pop">
                {c.rank}
              </span>
            ))}
          </span>
        )}
      </div>
    </div>
  );
}
