import type { StandardCard } from "@shengji/game-engine";
import { sortGongzhuHand } from "../../ui/gongzhu";
import { PlayingCard } from "../PlayingCard";

const PER_ROW = 8;

/** Scoring cards a player has taken, face up for everyone: the overlapped mini-cards of Sheng Ji's captured points. */
export function TakenCards({ cards, testId, className = "" }: { cards: readonly StandardCard[]; testId: string; className?: string }) {
  if (cards.length === 0) return null;
  const sorted = sortGongzhuHand(cards);
  const rows = Array.from({ length: Math.ceil(sorted.length / PER_ROW) }, (_, i) => sorted.slice(i * PER_ROW, (i + 1) * PER_ROW));
  return (
    <div className={`w-full min-w-0 ${className}`} data-testid={testId}>
      {rows.map((row, r) => (
        // A long row tightens to its container; a second row tucks under the first, leaving its corners showing.
        <div key={r} className={`flex pr-8 ${r > 0 ? "relative -mt-4" : ""}`}>
          {row.map((card) => (
            <span key={card.id} className="card-enter w-0 min-w-0 max-w-4 flex-1">
              <PlayingCard card={card} size="xs" showPoints={false} />
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
