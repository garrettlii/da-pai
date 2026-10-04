import { teamOf, type Seat } from "@shengji/game-engine";
import type { SeatInfo } from "@shengji/shared";
import { CardBack } from "./PlayingCard";
import { seatName } from "../ui/labels";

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
  orientation: "horizontal" | "vertical";
}

/** Another player: name, team relationship, card backs + count, turn and dealer markers. */
export function SeatPanel({ seat, info, cardCount, relation, isTurn, isDealer, defending, rolesOpen = false, orientation }: SeatPanelProps) {
  const backs = Math.min(cardCount, orientation === "horizontal" ? 12 : 8);
  const relationClass = relation === "partner" ? "bg-emerald-200 text-emerald-950" : "bg-rose-200 text-rose-950";
  return (
    <div
      // Phones: always a compact column without card backs. sm+: full panel in the given orientation.
      className={`flex min-w-0 flex-col items-center gap-1 rounded-xl px-2 py-1.5 transition-shadow sm:gap-2 sm:px-3 sm:py-2 ${
        isTurn ? "bg-amber-200/20 shadow-[0_0_0_3px_rgba(252,211,77,0.9)]" : "bg-black/20"
      } ${orientation === "horizontal" ? "sm:flex-row" : ""}`}
      data-testid={`seat-${seat}`}
      aria-label={`${info?.name ?? seatName(seat)}, ${relation}, ${cardCount} cards${isTurn ? ", their turn" : ""}${
        info?.connected === false ? ", disconnected" : ""
      }`}
    >
      <div className="flex min-w-0 max-w-full flex-col items-center gap-1 text-center">
        <div className="flex min-w-0 max-w-full items-center gap-1">
          <span
            className={`h-2 w-2 rounded-full ${info?.connected === false ? "bg-slate-400" : "bg-emerald-400"}`}
            title={info?.connected === false ? "Disconnected" : "Connected"}
            aria-hidden
          />
          <span className="truncate text-sm font-semibold text-white sm:max-w-[9rem] sm:text-base">{info?.name ?? seatName(seat)}</span>
        </div>
        <div className="flex flex-wrap justify-center gap-1 text-[10px] font-semibold sm:text-[11px]">
          <span className={`rounded px-1.5 py-0.5 ${relationClass}`}>{relation === "partner" ? "Partner" : "Opponent"}</span>
          <span className="hidden rounded bg-white/15 px-1.5 py-0.5 text-white sm:inline">
            {seatName(seat)} · Team {teamOf(seat)}
          </span>
          {!rolesOpen && (
            <span className={`rounded px-1.5 py-0.5 ${defending ? "bg-sky-200 text-sky-950" : "bg-orange-200 text-orange-950"}`}>
              {defending ? "庄家方" : "抓分方"}
            </span>
          )}
          {isDealer && !rolesOpen && <span className="rounded bg-amber-300 px-1.5 py-0.5 text-amber-950">庄 Dealer</span>}
          {info?.isBot && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-slate-800">Bot</span>}
          {info?.connected === false && <span className="rounded bg-slate-500 px-1.5 py-0.5 text-white">Offline</span>}
        </div>
      </div>
      <div className={`flex items-center ${orientation === "vertical" ? "flex-col" : "flex-row"}`}>
        <div className={`hidden sm:flex ${orientation === "vertical" ? "flex-col" : "flex-row"}`}>
          {Array.from({ length: backs }, (_, i) => (
            <CardBack key={i} size="xs" className={i === 0 ? "" : orientation === "vertical" ? "-mt-8" : "-ml-6"} />
          ))}
        </div>
        <span className="m-1 rounded-full bg-black/40 px-2 py-0.5 text-sm font-bold text-white" data-testid={`count-${seat}`}>
          {cardCount}
        </span>
      </div>
    </div>
  );
}
