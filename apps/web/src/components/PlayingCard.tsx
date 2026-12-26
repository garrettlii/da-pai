import { useId, type ReactNode } from "react";
import { pointValue, SUIT_SYMBOL, type Card } from "@shengji/game-engine";
import { cardText, isRedSuit } from "../ui/labels";
import { useChineseOnly } from "../ui/locale";
import { Zh } from "./Zh";

/** "fill" takes its size from the parent, which must be a size container so the print scales too. */
export type CardSize = "xs" | "sm" | "md" | "lg" | "trick" | "fill";

const SIZE_CLASS: Record<CardSize, string> = {
  xs: "w-8 h-11 text-[10px] rounded",
  sm: "w-11 h-16 text-xs rounded-md",
  md: "w-14 h-20 text-sm rounded-md sm:w-[4.75rem] sm:h-[6.85rem] sm:text-base",
  lg: "w-16 h-24 text-base rounded-lg sm:w-[clamp(4.5rem,6vw,6.35rem)] sm:h-[clamp(6.5rem,8.7vw,9.2rem)] sm:text-[clamp(1rem,1.25vw,1.35rem)] sm:rounded-xl",
  trick: "w-12 h-[4.5rem] text-xs rounded-md sm:w-[clamp(5.2rem,6.6vw,7.2rem)] sm:h-[clamp(7.5rem,9.6vw,10.4rem)] sm:text-[clamp(1.2rem,1.45vw,1.6rem)] sm:rounded-xl",
  fill: "w-full h-full text-[27cqw] rounded-lg",
};

const EMBLEM_SIZE_CLASS: Record<CardSize, string> = {
  xs: "w-4 h-4",
  sm: "w-6 h-6",
  md: "w-8 h-8 sm:w-10 sm:h-10",
  lg: "w-9 h-9 sm:w-[clamp(2.5rem,3.3vw,3.5rem)] sm:h-[clamp(2.5rem,3.3vw,3.5rem)]",
  trick: "w-7 h-7 sm:w-[clamp(3.1rem,4vw,4.4rem)] sm:h-[clamp(3.1rem,4vw,4.4rem)]",
  fill: "w-9 h-9",
};

export interface PlayingCardProps {
  card: Card;
  size?: CardSize;
  /** Ring colour for emphasis (winning card, forced throw component, level card reveal). */
  highlight?: "winner" | "forced" | "level" | null;
  /** Small marker for trump cards in the player's own hand. */
  trumpMark?: boolean;
  /** Distinct level-card tag (`级`) and foil border when true. */
  isLevel?: boolean;
  /** Small corner indicator (`底`) for newly picked-up kitty cards. */
  isKitty?: boolean;
  /** Highlight point cards (5, 10, K) with a warm tint and point badge. */
  showPoints?: boolean;
  dimmed?: boolean;
  /** Drawn in the middle instead of the suit symbol. */
  emblem?: ReactNode;
  className?: string;
}

const HIGHLIGHT_CLASS = {
  winner: "ring-4 ring-amber-300",
  forced: "ring-4 ring-rose-400",
  level: "ring-4 ring-sky-300",
} as const;

function cardFaceClass(card: Card, trumpMark: boolean, isLevel: boolean, isPointCard: boolean): string {
  if (isLevel) {
    return "border-amber-500 bg-gradient-to-br from-amber-50 via-yellow-50 to-amber-100/90 ring-1 ring-inset ring-amber-300/70";
  }
  if (trumpMark) {
    if (card.kind === "joker" && card.joker === "big") {
      return "border-amber-400 bg-gradient-to-br from-amber-50 via-rose-50/70 to-amber-100/80";
    }
    return "bg-amber-50 border-amber-400";
  }
  if (card.kind === "joker") {
    return card.joker === "big"
      ? "border-rose-300 bg-gradient-to-br from-white via-rose-50/50 to-amber-50/70"
      : "border-slate-300 bg-gradient-to-br from-white via-slate-50 to-slate-100/85";
  }
  if (isPointCard) {
    return "bg-[#fffdf0] border-amber-300/90";
  }
  return "bg-white border-slate-300";
}

export function PlayingCard({
  card,
  size = "md",
  highlight = null,
  trumpMark = false,
  isLevel = false,
  isKitty = false,
  showPoints = true,
  dimmed = false,
  emblem,
  className = "",
}: PlayingCardProps) {
  const zhOnly = useChineseOnly();
  const pts = showPoints ? pointValue(card) : 0;
  const face = cardFaceClass(card, trumpMark, isLevel, pts > 0);
  const base = `relative flex select-none flex-col shadow-[0_6px_18px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.7)] border ${face} ${SIZE_CLASS[size]} ${
    highlight ? HIGHLIGHT_CLASS[highlight] : ""
  } ${dimmed ? "opacity-60" : ""} ${className}`;

  if (card.kind === "joker") {
    const isBig = card.joker === "big";
    const color = isBig ? "text-red-600" : "text-slate-800";
    const verticalChars = zhOnly ? (isBig ? ["大", "王"] : ["小", "王"]) : "JOKER".split("");
    return (
      <div className={base} aria-label={cardText(card, zhOnly)} role="img">
        <span className={`absolute left-1 top-0.5 flex flex-col items-center text-[0.72em] font-black leading-[0.92] ${color}`} aria-hidden>
          {verticalChars.map((ch, i) => (
            <span key={i}>{ch}</span>
          ))}
        </span>
        <div className="m-auto pl-2" aria-hidden>
          <JokerEmblem big={isBig} size={size} />
        </div>
        <span className={`absolute bottom-0.5 right-1 text-[0.55em] font-bold ${color}`}>
          <Zh>{isBig ? "大王" : "小王"}</Zh>
        </span>
        <CornerBadges isLevel={isLevel} trumpMark={trumpMark} isKitty={isKitty} points={pts} size={size} zhOnly={zhOnly} />
      </div>
    );
  }

  const color = isRedSuit(card.suit) ? "text-red-600" : "text-slate-900";
  const symbol = SUIT_SYMBOL[card.suit];
  return (
    <div className={base} aria-label={cardText(card, zhOnly)} role="img">
      <span className={`absolute left-1 top-0.5 flex flex-col items-center font-bold leading-none ${color}`} aria-hidden>
        <span>{card.rank}</span>
        <span>{symbol}</span>
      </span>
      <span className={`m-auto text-[1.9em] leading-none ${color}`} aria-hidden>
        {emblem ?? symbol}
      </span>
      <span className={`absolute bottom-0.5 right-1 rotate-180 font-bold leading-none ${color}`} aria-hidden>
        {card.rank}
      </span>
      <CornerBadges isLevel={isLevel} trumpMark={trumpMark} isKitty={isKitty} points={pts} size={size} zhOnly={zhOnly} />
    </div>
  );
}

function JokerEmblem({ big, size }: { big: boolean; size: CardSize }) {
  const bodyFill = big ? "#dc2626" : "#334155";
  const accentFill = big ? "#f59e0b" : "#cbd5e1";
  const strokeColor = big ? "#991b1b" : "#0f172a";
  return (
    <svg viewBox="0 0 36 36" className={EMBLEM_SIZE_CLASS[size]} fill="none" aria-hidden>
      {/* Crown / jester base */}
      <path
        d="M6 25L9 13L14.5 19L18 9L21.5 19L27 13L30 25H6Z"
        fill={bodyFill}
        stroke={strokeColor}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <rect x="6.5" y="25.5" width="23" height="3.2" rx="1.4" fill={accentFill} stroke={strokeColor} strokeWidth="1.1" />
      {/* Peak jewels */}
      <circle cx="9" cy="11.5" r="2" fill={accentFill} stroke={strokeColor} strokeWidth="1" />
      <circle cx="18" cy="7.5" r="2.3" fill={accentFill} stroke={strokeColor} strokeWidth="1" />
      <circle cx="27" cy="11.5" r="2" fill={accentFill} stroke={strokeColor} strokeWidth="1" />
      {/* Center star / diamond */}
      <path d="M18 16.5L19.8 20L18 23.5L16.2 20L18 16.5Z" fill={accentFill} />
    </svg>
  );
}

function CornerBadges({
  isLevel,
  trumpMark,
  isKitty,
  points,
  size,
  zhOnly,
}: {
  isLevel: boolean;
  trumpMark: boolean;
  isKitty: boolean;
  points: number;
  size: CardSize;
  zhOnly: boolean;
}) {
  return (
    <>
      {isLevel ? <LevelMark zhOnly={zhOnly} /> : trumpMark ? <TrumpMark zhOnly={zhOnly} /> : null}
      {(isKitty || points > 0) && (
        <span className="absolute right-0.5 top-0.5 flex items-center gap-0.5">
          {points > 0 &&
            (size === "xs" ? (
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500 ring-1 ring-amber-200" title={zhOnly ? `${points}分` : `${points} pts`} />
            ) : (
              <span
                className="rounded-full bg-amber-300/95 px-1 text-[9px] font-black leading-tight text-amber-950 shadow-xs"
                title={zhOnly ? `${points}分` : `${points} pts`}
              >
                {points}
              </span>
            ))}
          {isKitty && (
            <span className="rounded-sm bg-sky-600 px-0.5 text-[9px] font-black leading-tight text-white shadow-xs" title={zhOnly ? "底牌" : "Kitty card"}>
              <Zh>底</Zh>
            </span>
          )}
        </span>
      )}
    </>
  );
}

/** Visible even when cards overlap: sits under the corner index. */
function TrumpMark({ zhOnly }: { zhOnly: boolean }) {
  return (
    <span className="absolute bottom-1 left-1 rounded-sm bg-amber-400 px-0.5 text-[9px] font-black leading-tight text-amber-950" title={zhOnly ? "主牌" : "Trump"}>
      <Zh>主</Zh>
    </span>
  );
}

/** Distinct level-card tag (`级`) in warm gold/amber. */
function LevelMark({ zhOnly }: { zhOnly: boolean }) {
  return (
    <span
      className="absolute bottom-1 left-1 rounded-sm bg-gradient-to-br from-amber-300 to-amber-500 px-0.5 text-[9px] font-black leading-tight text-amber-950 ring-1 ring-amber-700/30"
      title={zhOnly ? "级牌" : "Level card"}
    >
      <Zh>级</Zh>
    </span>
  );
}

export function CardBack({ size = "sm", className = "" }: { size?: CardSize; className?: string }) {
  const patternId = useId();
  return (
    <div
      className={`${SIZE_CLASS[size]} relative overflow-hidden border border-slate-200/90 bg-white p-[2px] shadow-[0_6px_18px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.7)] ${className}`}
      aria-hidden
    >
      <div className="relative h-full w-full overflow-hidden rounded-[inherit] border border-amber-200/40 bg-gradient-to-br from-rose-800 via-rose-900 to-rose-950">
        <svg className="h-full w-full opacity-35" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
          <defs>
            <pattern id={patternId} width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M5 0L10 5L5 10L0 5Z" fill="none" stroke="#fde68a" strokeWidth="0.8" />
              <circle cx="5" cy="5" r="0.9" fill="#fde68a" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${patternId})`} />
        </svg>
        <div className="pointer-events-none absolute inset-[3px] rounded-[inherit] border border-amber-200/35" />
      </div>
    </div>
  );
}
