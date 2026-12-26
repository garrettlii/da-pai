import type { Seat } from "@shengji/game-engine";
import type { GongzhuView } from "@shengji/game-engine/gongzhu";
import type { TableMeta } from "@shengji/shared";
import { lastTrickDelta, signed } from "../../ui/gongzhu";
import { playerDisplayName, relativePosition, type RelativePosition } from "../../ui/labels";
import { useChineseOnly } from "../../ui/locale";
import { Felt, TrickResult, TrickSlot, useTrickResolution } from "../TrickParts";
import { Zh } from "../Zh";

/** Short phones: the top and bottom cards step aside so neither covers the other. */
const STEP_ASIDE: Partial<Record<RelativePosition, string>> = {
  top: "max-sm:[@media(max-height:600px)]:-translate-x-6",
  bottom: "max-sm:[@media(max-height:600px)]:translate-x-6",
};

/** Center of the table: the current trick, or the last completed one until someone leads. */
export function GongzhuTrick({ view, meta }: { view: GongzhuView; meta: TableMeta }) {
  const zhOnly = useChineseOnly();
  const completedCount = view.completedTricks.length;
  const last = view.completedTricks.at(-1);
  const stage = useTrickResolution(completedCount, view.currentTrick.length > 0);
  const showingLast = view.currentTrick.length === 0 && last !== undefined;
  const plays = showingLast ? last.plays : view.currentTrick;
  const winner: Seat | null = showingLast && stage !== "beat" ? last.winner : null;
  const celebrating = winner !== null && stage === "sweep";
  const delta = winner === null ? 0 : lastTrickDelta(view.completedTricks);
  // Only my own pick-ups are good or bad news; everyone else's stay neutral.
  const tone = winner === view.seat && delta !== 0 ? (delta < 0 ? "win" : "lose") : null;
  const points = delta === 0 ? null : zhOnly ? `${signed(delta)} 分` : `${signed(delta)} pts`;

  return (
    <Felt myTurn={view.turn === view.seat} flash={celebrating ? tone : null}>
      {winner !== null && (
        <TrickResult resultKey={completedCount} points={points} tone={tone} celebrating={celebrating}>
          {zhOnly ? (
            <>
              <Zh>上一轮</Zh> · {playerDisplayName(meta, winner, true)} <Zh>胜出</Zh>
            </>
          ) : (
            `Last trick · ${playerDisplayName(meta, winner, false)} won`
          )}
          {points && ` (${points})`}
        </TrickResult>
      )}
      {plays.map(({ seat, card }) => (
        <TrickSlot
          key={seat}
          position={relativePosition(view.seat, seat)}
          testId={`trick-${seat}`}
          cards={[card]}
          isWinner={winner === seat}
          sweepTo={celebrating && winner !== seat ? relativePosition(view.seat, winner) : null}
          celebrating={celebrating}
          cool={delta > 0}
          ring={!showingLast}
          dimmed={winner !== null && !celebrating && winner !== seat}
          frameClass={STEP_ASIDE[relativePosition(view.seat, seat)]}
          showPoints={false}
        />
      ))}
    </Felt>
  );
}
