import { useRef } from "react";
import type { Card } from "@shengji/game-engine";
import { PlayingCard } from "./PlayingCard";
import { cardText } from "../ui/labels";

export interface HandProps {
  cards: Card[];
  selected: ReadonlySet<string>;
  onToggle: (cardId: string) => void;
  isTrump: (card: Card) => boolean;
  /** Card ids publicly revealed by this player's declaration. */
  revealedIds: ReadonlySet<string>;
  /** Cards from a play the server just rejected; `nonce` restarts the animation on repeat rejections. */
  rejected?: { ids: ReadonlySet<string>; nonce: number } | null;
  disabled?: boolean;
}

/**
 * The player's own hand. Click/tap or Space toggles selection; Left/Right
 * arrows move focus between cards. Enter submits the selection (handled by
 * GameScreen).
 */
export function Hand({ cards, selected, onToggle, isTrump, revealedIds, rejected = null, disabled = false }: HandProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const next = Math.min(cards.length - 1, Math.max(0, index + (event.key === "ArrowRight" ? 1 : -1)));
      refs.current[next]?.focus();
    }
  };

  return (
    <div className="hand-scroll w-full overflow-x-auto overflow-y-visible pb-2 pt-6" data-testid="hand">
      <div className="mx-auto flex w-max items-end px-4" role="group" aria-label="Your hand">
        {cards.map((card, index) => {
          const isSelected = selected.has(card.id);
          const isRejected = rejected?.ids.has(card.id) ?? false;
          return (
            <button
              key={card.id}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="button"
              data-card-id={card.id}
              aria-pressed={isSelected}
              aria-label={`${cardText(card)}${isSelected ? ", selected" : ""}`}
              disabled={disabled}
              onClick={() => onToggle(card.id)}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={`card-enter relative -ml-7 first:ml-0 rounded-lg transition-transform duration-150 focus-visible:z-20 focus-visible:outline focus-visible:outline-3 focus-visible:outline-sky-300 sm:-ml-8 ${
                isSelected ? "-translate-y-5" : "hover:-translate-y-1.5"
              } ${disabled ? "cursor-default" : "cursor-pointer"}`}
            >
              <span key={isRejected ? `reject-${rejected?.nonce}` : "card"} className={isRejected ? "card-reject" : "block"} data-rejected={isRejected || undefined}>
                <PlayingCard card={card} size="lg" trumpMark={isTrump(card)} highlight={revealedIds.has(card.id) ? "level" : null} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
