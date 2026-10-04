import type { Card } from "@shengji/game-engine";
import { SUIT_SYMBOL } from "@shengji/game-engine";
import { cardText, isRedSuit } from "../ui/labels";

export type CardSize = "xs" | "sm" | "md" | "lg";

const SIZE_CLASS: Record<CardSize, string> = {
  xs: "w-8 h-11 text-[10px] rounded",
  sm: "w-11 h-16 text-xs rounded-md",
  md: "w-14 h-20 text-sm rounded-md sm:w-16 sm:h-24 sm:text-base",
  lg: "w-16 h-24 text-base rounded-lg sm:w-[4.5rem] sm:h-[6.5rem] sm:text-lg",
};

export interface PlayingCardProps {
  card: Card;
  size?: CardSize;
  /** Ring colour for emphasis (winning card, forced throw component, level card reveal). */
  highlight?: "winner" | "forced" | "level" | null;
  /** Small marker for trump cards in the player's own hand. */
  trumpMark?: boolean;
  dimmed?: boolean;
  className?: string;
}

const HIGHLIGHT_CLASS = {
  winner: "ring-4 ring-amber-300",
  forced: "ring-4 ring-rose-400",
  level: "ring-4 ring-sky-300",
} as const;

export function PlayingCard({ card, size = "md", highlight = null, trumpMark = false, dimmed = false, className = "" }: PlayingCardProps) {
  const face = trumpMark ? "bg-amber-50 border-amber-400" : "bg-white border-slate-300";
  const base = `relative flex select-none flex-col shadow-md border ${face} ${SIZE_CLASS[size]} ${
    highlight ? HIGHLIGHT_CLASS[highlight] : ""
  } ${dimmed ? "opacity-60" : ""} ${className}`;

  if (card.kind === "joker") {
    const color = card.joker === "big" ? "text-red-600" : "text-slate-900";
    return (
      <div className={base} aria-label={cardText(card)} role="img">
        <span className={`absolute left-1 top-0.5 flex flex-col items-center text-[0.8em] font-black leading-[0.95] ${color}`} aria-hidden>
          {"JOKER".split("").map((ch, i) => (
            <span key={i}>{ch}</span>
          ))}
        </span>
        <span className={`m-auto pl-2 text-[1.9em] leading-none ${color}`} aria-hidden>
          {card.joker === "big" ? "★" : "☆"}
        </span>
        <span className={`absolute bottom-0.5 right-1 text-[0.55em] font-bold ${color}`}>{card.joker === "big" ? "大王" : "小王"}</span>
        {trumpMark && <TrumpMark />}
      </div>
    );
  }

  const color = isRedSuit(card.suit) ? "text-red-600" : "text-slate-900";
  const symbol = SUIT_SYMBOL[card.suit];
  return (
    <div className={base} aria-label={cardText(card)} role="img">
      <span className={`absolute left-1 top-0.5 flex flex-col items-center font-bold leading-none ${color}`}>
        <span>{card.rank}</span>
        <span>{symbol}</span>
      </span>
      <span className={`m-auto text-[1.9em] leading-none ${color}`} aria-hidden>
        {symbol}
      </span>
      <span className={`absolute bottom-0.5 right-1 rotate-180 font-bold leading-none ${color}`} aria-hidden>
        {card.rank}
      </span>
      {trumpMark && <TrumpMark />}
    </div>
  );
}

/** Visible even when cards overlap: sits under the corner index. */
function TrumpMark() {
  return (
    <span className="absolute bottom-1 left-1 rounded-sm bg-amber-400 px-0.5 text-[9px] font-black leading-tight text-amber-950" title="Trump" aria-hidden>
      主
    </span>
  );
}

export function CardBack({ size = "sm", className = "" }: { size?: CardSize; className?: string }) {
  return (
    <div
      className={`${SIZE_CLASS[size]} border border-slate-300 bg-gradient-to-br from-rose-800 to-rose-950 shadow ${className}`}
      aria-hidden
      style={{ backgroundImage: "repeating-linear-gradient(45deg, rgba(255,255,255,.12) 0 2px, transparent 2px 6px)" }}
    />
  );
}
