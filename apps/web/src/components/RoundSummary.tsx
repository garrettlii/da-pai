import type { PlayerGameView, RoundResult } from "@shengji/game-engine";
import type { TableMeta } from "@shengji/shared";
import { PlayingCard } from "./PlayingCard";
import { seatName } from "../ui/labels";

export interface RoundSummaryProps {
  view: PlayerGameView;
  meta: TableMeta;
  onContinue: () => void;
  /** Shown once the match is won (e.g. play again / leave). */
  matchOverActions?: React.ReactNode;
}

function Row({ label, value, strong = false }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-6 ${strong ? "text-base font-bold" : "text-sm"}`}>
      <span className="text-slate-600">{label}</span>
      <span>{value}</span>
    </div>
  );
}

function levelChange(before: string, after: string, passedAce: boolean): string {
  return passedAce ? `${before} → past A (wins!)` : `${before} → ${after}`;
}

/** End-of-round breakdown (GAMERULES §44). */
export function RoundSummary({ view, meta, onContinue, matchOverActions }: RoundSummaryProps) {
  const r: RoundResult | null = view.roundResult;
  if (!r) return null;
  const matchOver = view.phase === "MATCH_COMPLETE";
  const ready = meta.readyForNextRound.includes(view.seat);
  const waitingFor = meta.seats.filter((s) => !s.isBot && !meta.readyForNextRound.includes(s.seat)).map((s) => s.name ?? seatName(s.seat));

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Round summary" data-testid="round-summary">
      <div className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-slate-900 shadow-2xl">
        <h2 className="text-xl font-black">{matchOver ? `Team ${r.matchWinner} wins the match! 🎉` : `Round ${r.roundNumber} complete`}</h2>
        <div className="mt-3 space-y-1">
          <Row label="Attackers captured" value={r.capturedPoints} />
          <Row label="Final-trick kitty bonus" value={`+${r.kittyBonus}`} />
          <Row label="Final attack score" value={r.finalAttackScore} strong />
        </div>

        {r.attackersWonFinalTrick && r.revealedKitty && (
          <div className="mt-3 rounded-lg bg-amber-50 p-2">
            <div className="text-xs font-semibold uppercase text-amber-800">抠底 · Buried kitty revealed</div>
            <div className="my-2 flex flex-wrap gap-1">
              {r.revealedKitty.map((card) => (
                <PlayingCard key={card.id} card={card} size="xs" />
              ))}
            </div>
            <Row label="Kitty points" value={r.kittyPoints ?? 0} />
            <Row label="Multiplier" value={`×${r.kittyMultiplier}`} />
            <Row label="Kitty bonus" value={r.kittyBonus} />
          </div>
        )}
        {!r.attackersWonFinalTrick && (
          <p className="mt-2 text-sm text-slate-600">Defenders ({seatName(r.finalTrickWinner)}) won the final trick — the kitty scores nothing.</p>
        )}

        <div className="mt-3 space-y-1 border-t pt-3">
          <Row label="Threshold" value={r.threshold} />
          <Row label="Shutout (defenders +2)" value={r.shutoutMaxAttackScore === 0 ? "0" : `≤ ${r.shutoutMaxAttackScore}`} />
          {r.defenderLevelsGained > 0 ? (
            <>
              <Row label="Shutout! Defenders gain" value={`+${r.defenderLevelsGained}`} strong />
              <Row label={`Team ${r.defendingTeam}`} value={levelChange(r.defendingLevelBefore, r.defendingLevelAfter, r.passedAce)} />
            </>
          ) : (
            <>
              <Row label="Levels gained" value={`+${r.levelsGained}`} strong />
              <Row label={`Team ${r.attackingTeam}`} value={levelChange(r.attackingLevelBefore, r.attackingLevelAfter, r.passedAce)} />
            </>
          )}
        </div>

        {!matchOver && (
          <div className="mt-3 space-y-1 border-t pt-3">
            <div className="text-xs font-semibold uppercase text-slate-500">Next round</div>
            <Row label={`Team ${r.nextDefendingTeam}`} value="defends" />
            <Row label={`Team ${r.nextAttackingTeam}`} value="attacks" />
            <Row label="Next dealer" value={seatName(r.nextDealer)} />
          </div>
        )}

        {matchOver && matchOverActions && <div className="mt-4 flex flex-wrap items-center justify-end gap-2">{matchOverActions}</div>}

        {!matchOver && (
          <div className="mt-4 flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500">{waitingFor.length > 0 ? `Waiting for: ${waitingFor.join(", ")}` : "Starting…"}</span>
            <button type="button" className="btn btn-gold" disabled={ready} onClick={onContinue} data-testid="continue-round" autoFocus>
              {ready ? "Ready" : "Continue"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
