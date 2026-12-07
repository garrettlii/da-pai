import type { PlayerGameView, RoundResult } from "@shengji/game-engine";
import type { TableMeta } from "@shengji/shared";
import { PlayingCard } from "./PlayingCard";
import { playerDisplayName, seatName, TEAM_NAME_ZH } from "../ui/labels";
import { useChineseOnly } from "../ui/locale";
import { Bi, Zh } from "./Zh";

export interface RoundSummaryProps {
  view: PlayerGameView;
  meta: TableMeta;
  onContinue: () => void;
  /** Shown once the match is won (e.g. play again / leave). */
  matchOverActions?: React.ReactNode;
}

function Row({ label, value, strong = false }: { label: React.ReactNode; value: React.ReactNode; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-6 ${strong ? "text-base font-bold" : "text-sm"}`}>
      <span className="text-slate-600">{label}</span>
      <span>{value}</span>
    </div>
  );
}

function levelChange(before: string, after: string, passedAce: boolean, zhOnly: boolean): string {
  if (passedAce) return zhOnly ? `${before} → 过A (获胜!)` : `${before} → past A (wins!)`;
  return `${before} → ${after}`;
}

/** End-of-round breakdown (GAMERULES §44). */
export function RoundSummary({ view, meta, onContinue, matchOverActions }: RoundSummaryProps) {
  const zhOnly = useChineseOnly();
  const r: RoundResult | null = view.roundResult;
  if (!r) return null;
  const matchOver = view.phase === "MATCH_COMPLETE";
  const ready = meta.readyForNextRound.includes(view.seat);
  const waitingFor = meta.seats
    .filter((s) => !s.isBot && !meta.readyForNextRound.includes(s.seat))
    .map((s) => playerDisplayName(meta, s.seat, zhOnly) || seatName(s.seat, zhOnly));

  const finalWinnerName = playerDisplayName(meta, r.finalTrickWinner, zhOnly);
  const nextDealerName = playerDisplayName(meta, r.nextDealer, zhOnly);
  const atkTeamLabel = zhOnly ? TEAM_NAME_ZH[r.attackingTeam] : `Team ${r.attackingTeam}`;
  const defTeamLabel = zhOnly ? TEAM_NAME_ZH[r.defendingTeam] : `Team ${r.defendingTeam}`;
  const nextDefTeamLabel = zhOnly ? TEAM_NAME_ZH[r.nextDefendingTeam] : `Team ${r.nextDefendingTeam}`;
  const nextAtkTeamLabel = zhOnly ? TEAM_NAME_ZH[r.nextAttackingTeam] : `Team ${r.nextAttackingTeam}`;
  const matchWinnerLabel = r.matchWinner ? (zhOnly ? TEAM_NAME_ZH[r.matchWinner] : `Team ${r.matchWinner}`) : "";

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Round summary" data-testid="round-summary">
      <div className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-slate-900 shadow-2xl">
        <h2 className="text-xl font-black">
          {matchOver ? (
            zhOnly ? (
              <>
                {matchWinnerLabel}过A<Zh>胜利</Zh>！🎉
              </>
            ) : (
              `${matchWinnerLabel} wins the match! 🎉`
            )
          ) : zhOnly ? (
            `第${r.roundNumber}局结算`
          ) : (
            `Round ${r.roundNumber} complete`
          )}
        </h2>
        <div className="mt-3 space-y-1">
          <Row label={zhOnly ? "抓分方桌面得分" : "Attackers captured"} value={r.capturedPoints} />
          <Row label={zhOnly ? "末轮抠底加分" : "Final-trick kitty bonus"} value={`+${r.kittyBonus}`} />
          <Row label={zhOnly ? "抓分方总得分" : "Final attack score"} value={r.finalAttackScore} strong />
        </div>

        {r.attackersWonFinalTrick && r.revealedKitty && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase text-amber-800">
                <Bi zh="抠底" en={`Buried kitty (${finalWinnerName})`} zhOnly={zhOnly} order="zh-first" sep=" · " />
                {zhOnly && ` (${finalWinnerName})`}
              </div>
              <span className="callout-pop rounded-full bg-amber-300 px-2 py-0.5 text-xs font-extrabold text-amber-950 shadow-xs">
                +{r.kittyBonus} {zhOnly ? "分" : "pts"} (×{r.kittyMultiplier})
              </span>
            </div>
            <div className="my-2 flex flex-wrap gap-1.5">
              {r.revealedKitty.map((card, i) => (
                <div key={card.id} className="kitty-flip" style={{ animationDelay: `${i * 80}ms` }}>
                  <PlayingCard card={card} size="xs" isKitty />
                </div>
              ))}
            </div>
            <Row label={zhOnly ? "底牌分数" : "Kitty points"} value={r.kittyPoints ?? 0} />
            <Row label={zhOnly ? "倍数" : "Multiplier"} value={`×${r.kittyMultiplier}`} />
            <Row label={zhOnly ? "抠底加分" : "Kitty bonus"} value={`+${r.kittyBonus}`} strong />
          </div>
        )}
        {!r.attackersWonFinalTrick && (
          <p className="mt-2 text-sm text-slate-600">
            {zhOnly ? (
              <>
                <Zh>庄家方</Zh>（{finalWinnerName}）守住末轮 — <Zh>底牌</Zh>不计分。
              </>
            ) : (
              `Defenders (${finalWinnerName}) won the final trick — the kitty scores nothing.`
            )}
          </p>
        )}

        <div className="mt-3 space-y-1 border-t pt-3">
          <Row label={zhOnly ? "升级基准分" : "Threshold"} value={r.threshold} />
          <Row
            label={zhOnly ? "光头 (+2级)" : "Shutout (defenders +2)"}
            value={r.shutoutMaxAttackScore === 0 ? "0" : `≤ ${r.shutoutMaxAttackScore}`}
          />
          {r.defenderLevelsGained > 0 ? (
            <>
              <Row
                label={
                  zhOnly ? (
                    <>
                      <Zh>光头</Zh>！<Zh>庄家方</Zh>升
                    </>
                  ) : (
                    "Shutout! Defenders gain"
                  )
                }
                value={`+${r.defenderLevelsGained}`}
                strong
              />
              <Row label={defTeamLabel} value={levelChange(r.defendingLevelBefore, r.defendingLevelAfter, r.passedAce, zhOnly)} />
            </>
          ) : (
            <>
              <Row label={zhOnly ? "升级数" : "Levels gained"} value={`+${r.levelsGained}`} strong />
              <Row label={atkTeamLabel} value={levelChange(r.attackingLevelBefore, r.attackingLevelAfter, r.passedAce, zhOnly)} />
            </>
          )}
        </div>

        {!matchOver && (
          <div className="mt-3 space-y-1 border-t pt-3">
            <div className="text-xs font-semibold uppercase text-slate-500">{zhOnly ? "下一局" : "Next round"}</div>
            <Row label={nextDefTeamLabel} value={zhOnly ? "守庄" : "defends"} />
            <Row label={nextAtkTeamLabel} value={zhOnly ? "抓分" : "attacks"} />
            <Row label={zhOnly ? "下局庄家" : "Next dealer"} value={nextDealerName} />
          </div>
        )}

        {matchOver && matchOverActions && <div className="mt-4 flex flex-wrap items-center justify-end gap-2">{matchOverActions}</div>}

        {!matchOver && (
          <div className="mt-4 flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500">
              {waitingFor.length > 0 ? (zhOnly ? `等待：${waitingFor.join("、")}` : `Waiting for: ${waitingFor.join(", ")}`) : zhOnly ? "即将开始…" : "Starting…"}
            </span>
            <button type="button" className="btn btn-gold" disabled={ready} onClick={onContinue} data-testid="continue-round" autoFocus>
              {zhOnly ? (ready ? <Zh>已准备</Zh> : <Zh>继续</Zh>) : ready ? "Ready" : "Continue"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
