import { useEffect, useState } from "react";
import { isLevelCard, SUITS, SUIT_SYMBOL, type PlayerGameView } from "@shengji/game-engine";
import { PlayingCard } from "./PlayingCard";
import { cardText, suitName } from "../ui/labels";
import { useChineseOnly } from "../ui/locale";
import { Bi, Zh } from "./Zh";

/** 翻底牌: the publicly revealed kitty cards and how trump was decided. */
export function KittyRevealPanel({ view }: { view: PlayerGameView }) {
  const zhOnly = useChineseOnly();
  const revealed = view.revealedKitty;
  const revealing = view.phase === "KITTY_TRUMP_REVEAL";
  // Linger briefly after the reveal so the trump call sinks in, then clear the table.
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    setExpired(false);
    if (revealing) return;
    const timer = setTimeout(() => setExpired(true), 3000);
    return () => clearTimeout(timer);
  }, [revealing]);
  if (!revealing && (revealed.length === 0 || expired)) return null;
  const trump = view.trump;
  const levelCardId = trump?.source === "kitty-level-card" ? trump.card.id : null;
  const compact = view.phase === "PLAYING";

  return (
    <section className="rounded-xl bg-black/25 px-3 py-2 text-white" aria-label="Kitty reveal" data-testid="kitty-reveal">
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-emerald-100/80">
        <Bi zh="翻底牌" en="Kitty reveal" zhOnly={zhOnly} order="zh-first" sep=" · " />{" "}
        {view.phase === "KITTY_TRUMP_REVEAL" && `(${revealed.length} / ${view.rules.kittySize})`}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {revealed.map((card) => (
          <PlayingCard
            key={card.id}
            card={card}
            size={compact ? "xs" : "sm"}
            isLevel={isLevelCard(card, view.levelRank)}
            highlight={card.id === levelCardId ? "level" : null}
            className="trick-enter"
          />
        ))}
        {view.phase === "KITTY_TRUMP_REVEAL" && (
          <span className="self-center text-sm text-white/80">
            {zhOnly ? (
              <>
                无人<Zh>亮主</Zh> — 正在<Zh>翻底牌</Zh>，手中仍可<Zh>亮主</Zh>。
              </>
            ) : (
              <>
                Nobody declared — revealing the kitty. You may still <Zh>亮主</Zh>.
              </>
            )}
          </span>
        )}
      </div>
      {trump?.source === "kitty-level-card" && (
        <p className="mt-1 font-semibold text-sky-200" role="status">
          {zhOnly ? (
            <>
              翻出 {cardText(trump.card, true)} — <Zh>{suitName(trump.suit, true)}</Zh>为<Zh>主</Zh>。
            </>
          ) : (
            `${cardText(trump.card)} revealed — ${suitName(trump.suit, false)} is trump.`
          )}
        </p>
      )}
      {trump?.source === "kitty-frequency" && (
        <div className="mt-1 text-sm" role="status">
          <div className="flex flex-wrap gap-3">
            {SUITS.map((s) => (
              <span key={s}>
                {SUIT_SYMBOL[s]} {zhOnly ? <Zh>{suitName(s, true)}</Zh> : suitName(s, false)}: {trump.counts[s]}
              </span>
            ))}
          </div>
          {trump.tiedSuits.length > 1 && (
            <div className="text-white/80">
              {zhOnly ? "同数按最后翻出花色决定：" : "Tie resolved by latest revealed tied suit:"}
            </div>
          )}
          <div className="font-semibold text-sky-200">
            {zhOnly ? (
              <>
                <Zh>{suitName(trump.suit, true)}</Zh>为<Zh>主</Zh>。
              </>
            ) : (
              `${suitName(trump.suit, false)} is trump.`
            )}
          </div>
        </div>
      )}
    </section>
  );
}
