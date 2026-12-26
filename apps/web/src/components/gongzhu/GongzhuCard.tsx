import type { StandardCard } from "@shengji/game-engine";
import { specialEmoji, weightTag } from "../../ui/gongzhu";
import { PlayingCard, type CardSize } from "../PlayingCard";

/** A card dressed for Gong Zhu: the pig, sheep and clover show themselves, and every card that counts says how much. */
export function GongzhuCard({ card, size = "fill", highlight = false, dimmed = false }: { card: StandardCard; size?: CardSize; highlight?: boolean; dimmed?: boolean }) {
  const emoji = specialEmoji(card);
  const tag = weightTag(card);
  return (
    <span className={`relative block h-full w-full rounded-lg [container-type:size] transition-[filter] duration-200 ${dimmed ? "brightness-[0.55]" : ""}`}>
      <PlayingCard card={card} size={size} showPoints={false} highlight={highlight ? "winner" : null} emblem={emoji ?? undefined} />
      {tag && size === "fill" && (
        // Bottom-left: the strip that stays visible when cards overlap.
        <span
          className={`absolute bottom-[3cqh] left-[3cqw] rounded-[3cqw] px-[3cqw] text-[13.5cqw] font-black leading-[1.35] ${
            tag.startsWith("−") ? "bg-emerald-600 text-white" : tag === "×2" ? "bg-violet-600 text-white" : "bg-rose-600 text-white"
          }`}
          aria-hidden
        >
          {tag}
        </span>
      )}
    </span>
  );
}
