import type { ReactNode } from "react";
import { PlayerAvatar } from "./Avatar";
import {
  getEffectiveSuit,
  isLevelCard,
  pointValue,
  teamOf,
  totalPoints,
  type PlayerGameView,
} from "@shengji/game-engine";
import type { Avatar, TableMeta } from "@shengji/shared";
import { isDealUpForGrabs, playerDisplayName, seatName, TEAM_NAME_ZH } from "../ui/labels";
import { useChineseOnly } from "../ui/locale";
import { PlayingCard } from "./PlayingCard";
import { ReactionBubble, type ActiveReaction } from "./ReactionMenu";
import { Bi, Zh } from "./Zh";

/**
 * Public tray of point cards (5, 10, K) captured by the attacking team across
 * completed tricks, rendered as a compact overlapping face-up mini-card stack.
 */
export function CapturedPointsTray({ view }: { view: PlayerGameView }) {
  const zhOnly = useChineseOnly();
  const capturedCards = view.completedTricks
    .filter((t) => t.attackersWon)
    .flatMap((t) => t.plays.flatMap((p) => p.cards))
    .filter((c) => pointValue(c) > 0);

  if (view.phase !== "PLAYING" && capturedCards.length === 0) return null;

  const ctx = { levelRank: view.levelRank, trumpSuit: view.trumpSuit };
  const capturedPts = totalPoints(capturedCards);

  return (
    <section
      className="flex min-w-0 max-w-[16rem] items-center gap-2 rounded-xl border border-white/10 bg-black/30 px-2 py-1 text-xs text-white sm:max-w-[19rem]"
      data-testid="captured-points-tray"
      aria-label={zhOnly ? `抓分牌 ${capturedPts}分` : `Captured point cards: ${capturedPts} pts`}
    >
      <div className="flex shrink-0 flex-col leading-tight">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-100/75">
          <Bi zh="抓分牌" en="Captured" pinyin="zhuā fēn pái" zhOnly={zhOnly} order="zh-first" placement="bottom" sep=" · " />
        </span>
        <span className="font-bold text-amber-200">
          {capturedPts}
          {zhOnly ? <Zh placement="bottom">分</Zh> : " pts"}
        </span>
      </div>

      {capturedCards.length > 0 ? (
        <div className="flex min-w-0 items-center overflow-x-auto py-0.5 pr-0.5">
          {capturedCards.map((card, index) => (
            <div key={card.id} className={index === 0 ? "shrink-0" : "-ml-5 shrink-0"}>
              <PlayingCard
                card={card}
                size="xs"
                trumpMark={getEffectiveSuit(card, ctx) === "trump"}
                isLevel={isLevelCard(card, view.levelRank)}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="flex h-9 min-w-10 items-center justify-center rounded border border-dashed border-white/20 bg-black/15 px-1.5 text-[10px] font-medium text-white/50">
          {zhOnly ? "0分" : "0 pts"}
        </div>
      )}
    </section>
  );
}

/**
 * Compact bottom plaque for the local player's seat showing display name,
 * team, attacking/defending role, dealer marker, buried-kitty indicator, and
 * active turn glow.
 */
export function YourSeatPlaque({
  view,
  meta,
  reaction = null,
}: {
  view: PlayerGameView;
  meta?: TableMeta;
  reaction?: ActiveReaction | null;
}) {
  const zhOnly = useChineseOnly();
  const seat = view.seat;
  const myTeam = teamOf(seat);
  const open = isDealUpForGrabs(view);
  const isDealer = view.dealer === seat;
  const defending = view.defendingTeam === myTeam;
  const isTurn = view.turn === seat;
  const displayName = playerDisplayName(meta, seat, zhOnly);

  return (
    <PlaqueShell
      avatar={meta?.seats[seat]?.avatar}
      name={displayName}
      detail={
        zhOnly ? (
          <>
            <Zh>{seatName(seat, true)}</Zh> · <Zh>{TEAM_NAME_ZH[myTeam]}</Zh>
          </>
        ) : (
          `${seatName(seat)} · Team ${myTeam}`
        )
      }
      isTurn={isTurn}
      className={isDealer && !open ? "dealer-frame" : ""}
      title={isDealer && !open ? (zhOnly ? "庄" : "Dealer (庄)") : undefined}
      ariaLabel={`${displayName}, ${zhOnly ? TEAM_NAME_ZH[myTeam] : `Team ${myTeam}`}${
        open ? "" : defending ? ", defending" : ", attacking"
      }${isDealer && !open ? ", dealer" : ""}${isTurn ? ", your turn" : ""}`}
      reaction={reaction}
    >
      {!open && (
        <div className="flex flex-col items-start gap-1">
          <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${defending ? "bg-sky-200 text-sky-950" : "bg-orange-200 text-orange-950"}`}>
            <Zh>{defending ? "庄家方" : "抓分方"}</Zh>
          </span>
        </div>
      )}
    </PlaqueShell>
  );
}

export interface PlaqueShellProps {
  avatar: Avatar | null | undefined;
  name: string;
  /** Beside the name on larger screens. */
  detail: ReactNode;
  isTurn: boolean;
  className?: string;
  title?: string;
  ariaLabel: string;
  reaction: ActiveReaction | null;
  children?: ReactNode;
}

/** The local player's plaque: avatar, name, and whatever the game adds beneath. */
export function PlaqueShell({ avatar, name, detail, isTurn, className = "", title, ariaLabel, reaction, children }: PlaqueShellProps) {
  return (
    <div
      className={`relative flex min-w-0 flex-col gap-1 rounded-2xl border px-2.5 py-1.5 text-xs shadow-lg backdrop-blur-md transition-shadow sm:gap-1.5 sm:px-3 sm:py-2 ${
        isTurn
          ? "turn-pulse border-amber-300/80 bg-black/55 shadow-[0_0_0_2px_rgba(252,211,77,0.85)]"
          : "border-white/15 bg-black/45"
      } ${className}`}
      title={title}
      data-testid="your-seat-plaque"
      aria-label={ariaLabel}
    >
      <div className="relative flex min-w-0 items-center gap-1.5">
        <PlayerAvatar avatar={avatar} className="h-7 w-7 sm:h-9 sm:w-9" />
        <span className="max-w-[7rem] truncate text-xs font-semibold text-white sm:max-w-[9rem] sm:text-sm">{name}</span>
        <span className="hidden text-[11px] font-medium text-white/65 sm:inline">{detail}</span>
        {reaction && (
          <div className="pointer-events-none absolute bottom-full left-1/2 z-30 -translate-x-1/2 pb-0.5">
            <ReactionBubble reaction={reaction} />
          </div>
        )}
      </div>
      {children}
    </div>
  );
}
