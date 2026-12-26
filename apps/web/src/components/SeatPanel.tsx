import type { ReactNode } from "react";
import type { Seat } from "@shengji/game-engine";
import type { SeatInfo } from "@shengji/shared";
import { PlayerAvatar } from "./Avatar";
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
  /** Active animated emoji reaction shown briefly beneath the player's name. */
  reaction?: ActiveReaction | null;
  orientation: "horizontal" | "vertical";
  /** Badges for games without team roles. */
  badges?: ReactNode;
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
  reaction = null,
  orientation,
  badges,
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
      } ${orientation === "horizontal" ? "sm:flex-row sm:gap-3" : "sm:min-w-[7.25rem]"} ${isDealer && !rolesOpen ? "dealer-frame" : ""}`}
      title={isDealer && !rolesOpen ? (zhOnly ? "庄" : "Dealer (庄)") : undefined}
      data-testid={`seat-${seat}`}
      aria-label={`${info?.name ?? seatName(seat)}, ${relation}, ${cardCount} cards${isDealer && !rolesOpen ? ", dealer" : ""}${isTurn ? ", their turn" : ""}${
        info?.connected === false ? ", disconnected" : ""
      }`}
    >
      <PlayerAvatar avatar={info?.avatar} isBot={info?.isBot} className="h-10 w-10 sm:h-14 sm:w-14" />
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
        <div className="flex flex-col items-center gap-1 text-[10px] font-semibold empty:hidden sm:text-[11px]">
          {!rolesOpen && (
            <span className={`rounded px-1.5 py-0.5 ${defending ? "bg-sky-200 text-sky-950" : "bg-orange-200 text-orange-950"}`}>
              <Zh placement={tooltipPlacement}>{defending ? "庄家方" : "抓分方"}</Zh>
            </span>
          )}
          {badges}
          {info?.connected === false && (
            <span className="rounded bg-slate-500 px-1.5 py-0.5 text-white">
              {info.isBot ? (zhOnly ? <Zh placement={tooltipPlacement}>离线·托管</Zh> : "Offline · bot playing") : zhOnly ? <Zh placement={tooltipPlacement}>离线</Zh> : "Offline"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
