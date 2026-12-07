import type { Seat } from "@shengji/game-engine";
import type { SeatInfo } from "@shengji/shared";
import { CardBack } from "./PlayingCard";
import { playerDisplayName, seatName } from "../ui/labels";
import { useChineseOnly } from "../ui/locale";
import { ReactionBubble, type ActiveReaction } from "./ReactionMenu";
import { Bi, Zh } from "./Zh";

export interface SeatPanelProps {
  seat: Seat;
  info: SeatInfo | undefined;
  cardCount: number;
  relation: "partner" | "opponent" | "you";
  isTurn: boolean;
  isDealer: boolean;
  defending: boolean;
  /** 抢庄: the first deal is still up for grabs, so no dealer or team roles yet. */
  rolesOpen?: boolean;
  /** Number of buried kitty cards held by the dealer (for visual indicator). */
  kittyCount?: number;
  /** Active animated emoji reaction shown briefly beneath the player's name. */
  reaction?: ActiveReaction | null;
  orientation: "horizontal" | "vertical";
}

/** Another player: compact frosted plaque with name, role/status badges, mini card back + count. */
export function SeatPanel({
  seat,
  info,
  cardCount,
  relation,
  isTurn,
  isDealer,
  defending,
  rolesOpen = false,
  kittyCount,
  reaction = null,
  orientation,
}: SeatPanelProps) {
  const zhOnly = useChineseOnly();
  const displayName = info
    ? playerDisplayName({ seats: [info, info, info, info], readyForNextRound: [], allowHistory: true }, seat, zhOnly)
    : seatName(seat, zhOnly);
  const tooltipPlacement = orientation === "horizontal" ? "bottom" : "top";

  return (
    <div
      className={`relative flex min-w-0 flex-col items-center gap-1 rounded-2xl border px-2 py-1.5 shadow-lg backdrop-blur-md transition-shadow sm:gap-1.5 sm:px-3 sm:py-2 ${
        isTurn
          ? "turn-pulse border-amber-300/70 bg-amber-950/45 shadow-[0_0_0_3px_rgba(252,211,77,0.9)]"
          : "border-white/15 bg-black/45"
      } ${orientation === "horizontal" ? "sm:flex-row sm:gap-3" : "sm:min-w-[7.25rem]"}`}
      data-testid={`seat-${seat}`}
      aria-label={`${info?.name ?? seatName(seat)}, ${relation}, ${cardCount} cards${isTurn ? ", their turn" : ""}${
        info?.connected === false ? ", disconnected" : ""
      }`}
    >
      <div className="flex min-w-0 max-w-full flex-col items-center gap-1 text-center">
        <div className="relative flex min-w-0 max-w-full items-center gap-1.5">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              info?.connected === false ? "bg-slate-400" : "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]"
            }`}
            title={info?.connected === false ? (zhOnly ? "离线" : "Disconnected") : zhOnly ? "在线" : "Connected"}
            aria-hidden
          />
          <span className="truncate text-xs font-semibold text-white sm:max-w-[8.5rem] sm:text-[15px]">{displayName}</span>
          {reaction && (
            <div className="pointer-events-none absolute left-1/2 top-full z-30 -translate-x-1/2 pt-0.5">
              <ReactionBubble reaction={reaction} />
            </div>
          )}
        </div>
        <div className="flex flex-wrap justify-center gap-1 text-[10px] font-semibold empty:hidden sm:text-[11px]">
          {!rolesOpen && (
            <span className={`rounded px-1.5 py-0.5 ${defending ? "bg-sky-200 text-sky-950" : "bg-orange-200 text-orange-950"}`}>
              <Zh placement={tooltipPlacement}>{defending ? "庄家方" : "抓分方"}</Zh>
            </span>
          )}
          {isDealer && !rolesOpen && (
            <span className="rounded bg-amber-300 px-1.5 py-0.5 text-amber-950">
              <Bi zh="庄" en="Dealer" zhOnly={zhOnly} order="zh-first" placement={tooltipPlacement} />
            </span>
          )}
          {isDealer && !rolesOpen && kittyCount ? (
            <span
              className="inline-flex items-center gap-1 rounded bg-amber-950/60 px-1.5 py-0.5 text-amber-200 ring-1 ring-amber-300/35"
              title={zhOnly ? `庄家底牌 ${kittyCount} 张（抠底目标）` : `Dealer holds ${kittyCount} buried kitty cards`}
            >
              <span className="relative inline-flex h-3 w-2.5 shrink-0" aria-hidden>
                <span className="absolute inset-0 translate-x-[1.5px] translate-y-[1.5px] rounded-[2px] border border-amber-200/40 bg-rose-950" />
                <span className="relative h-full w-full rounded-[2px] border border-amber-200/70 bg-gradient-to-br from-rose-700 to-rose-950" />
              </span>
              <span>
                <Zh placement={tooltipPlacement}>底</Zh> ×{kittyCount}
              </span>
            </span>
          ) : null}
          {info?.connected === false && (
            <span className="rounded bg-slate-500 px-1.5 py-0.5 text-white">
              {zhOnly ? <Zh placement={tooltipPlacement}>离线</Zh> : "Offline"}
            </span>
          )}
        </div>
      </div>
      <div className={`flex items-center gap-1.5 rounded-xl bg-black/35 px-2 py-1 ring-1 ring-white/10 ${cardCount === 0 ? "opacity-55" : ""}`}>
        <CardBack size="xs" className="shrink-0 shadow-[0_2px_6px_rgba(0,0,0,0.45)]" />
        <span className="text-sm font-extrabold tabular-nums leading-none text-white sm:text-base" data-testid={`count-${seat}`}>
          {cardCount}
        </span>
      </div>
    </div>
  );
}
