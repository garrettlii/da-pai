import type { PlayerGameView, Seat, TrickPlay } from "@shengji/game-engine";
import { PlayingCard } from "./PlayingCard";
import { relativePosition, seatName, type RelativePosition } from "../ui/labels";

const SLOT_CLASS: Record<RelativePosition, string> = {
  bottom: "col-start-2 row-start-3 justify-self-center self-end",
  top: "col-start-2 row-start-1 justify-self-center self-start",
  left: "col-start-1 row-start-2 justify-self-start self-center",
  right: "col-start-3 row-start-2 justify-self-end self-center",
};

/** Center of the table: the current trick, or the last completed trick between tricks. */
export function TrickArea({ view }: { view: PlayerGameView }) {
  const current = view.currentTrick;
  const last = view.completedTricks.at(-1) ?? null;
  const showingLast = (!current || current.plays.length === 0) && last !== null && (view.phase === "PLAYING" || view.phase === "ROUND_SCORING" || view.phase === "MATCH_COMPLETE");
  const plays: TrickPlay[] = showingLast ? last.plays : (current?.plays ?? []);
  const winner: Seat | null = showingLast ? last.winner : null;
  const failure = view.lastThrowFailure;
  const forcedIds = new Set(failure && current?.plays[0]?.seat === failure.seat ? failure.forced.map((c) => c.id) : []);

  return (
    // Shares the column with the declaration panels; on phones it shrinks while the table is empty so they stay in view.
    <div
      className={`relative grid w-full flex-1 grid-cols-[1fr_auto_1fr] grid-rows-[1fr_auto_1fr] gap-2 p-2 ${
        plays.length === 0 ? "min-h-16 sm:min-h-[15rem]" : "min-h-[15rem]"
      }`}
      data-testid="trick-area"
    >
      {showingLast && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/30 px-3 py-1 text-xs font-semibold text-white/90">
          Last trick · {seatName(last.winner)} won{last.points > 0 ? ` (${last.points} pts)` : ""}
        </div>
      )}
      {plays.map((play) => {
        const position = relativePosition(view.seat, play.seat);
        const isWinner = winner === play.seat;
        return (
          <div key={play.seat} className={`trick-enter flex flex-col items-center gap-1 ${SLOT_CLASS[position]}`} data-testid={`trick-${play.seat}`}>
            <div className="flex">
              {play.cards.map((card, i) => (
                <PlayingCard
                  key={card.id}
                  card={card}
                  size="md"
                  className={i === 0 ? "" : "-ml-8"}
                  highlight={isWinner ? "winner" : forcedIds.has(card.id) ? "forced" : null}
                  dimmed={showingLast && !isWinner}
                />
              ))}
            </div>
            <span className="rounded bg-black/30 px-2 text-xs font-medium text-white">{seatName(play.seat)}</span>
          </div>
        );
      })}
    </div>
  );
}
