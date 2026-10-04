import { SUITS, SUIT_NAME, SUIT_SYMBOL, type PlayerGameView } from "@shengji/game-engine";
import { PlayingCard } from "./PlayingCard";
import { cardText } from "../ui/labels";

/** 翻底牌: the publicly revealed kitty cards and how trump was decided. */
export function KittyRevealPanel({ view }: { view: PlayerGameView }) {
  const revealed = view.revealedKitty;
  if (revealed.length === 0 && view.phase !== "KITTY_TRUMP_REVEAL") return null;
  const trump = view.trump;
  const levelCardId = trump?.source === "kitty-level-card" ? trump.card.id : null;
  const compact = view.phase === "PLAYING";

  return (
    <section className="rounded-xl bg-black/25 px-3 py-2 text-white" aria-label="Kitty reveal" data-testid="kitty-reveal">
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-emerald-100/80">
        翻底牌 · Kitty reveal {view.phase === "KITTY_TRUMP_REVEAL" && `(${revealed.length} / ${view.rules.kittySize})`}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {revealed.map((card) => (
          <PlayingCard key={card.id} card={card} size={compact ? "xs" : "sm"} highlight={card.id === levelCardId ? "level" : null} className="trick-enter" />
        ))}
        {view.phase === "KITTY_TRUMP_REVEAL" && (
          <span className="self-center text-sm text-white/80">Nobody declared — revealing the kitty. You may still 亮主.</span>
        )}
      </div>
      {trump?.source === "kitty-level-card" && (
        <p className="mt-1 font-semibold text-sky-200" role="status">
          {cardText(trump.card)} revealed — {SUIT_NAME[trump.suit]} is trump.
        </p>
      )}
      {trump?.source === "kitty-frequency" && (
        <div className="mt-1 text-sm" role="status">
          <div className="flex flex-wrap gap-3">
            {SUITS.map((s) => (
              <span key={s}>
                {SUIT_SYMBOL[s]} {SUIT_NAME[s]}: {trump.counts[s]}
              </span>
            ))}
          </div>
          {trump.tiedSuits.length > 1 && <div className="text-white/80">Tie resolved by latest revealed tied suit:</div>}
          <div className="font-semibold text-sky-200">{SUIT_NAME[trump.suit]} is trump.</div>
        </div>
      )}
    </section>
  );
}
