import { SEATS } from "@shengji/game-engine";
import { scoringPiles, type GongzhuView } from "@shengji/game-engine/gongzhu";
import type { TableMeta } from "@shengji/shared";
import { useState } from "react";
import { signed } from "../../ui/gongzhu";
import { playerDisplayName } from "../../ui/labels";
import { useChineseOnly } from "../../ui/locale";
import { Zh } from "../Zh";
import { TakenCards } from "./TakenCards";

export interface GongzhuSummaryProps {
  view: GongzhuView;
  meta: TableMeta;
  onContinue: () => void;
  /** Host only. */
  onEndGame?: () => void;
}

/** End of a round: what everyone took and where the totals stand, lowest first. */
export function GongzhuSummary({ view, meta, onContinue, onEndGame }: GongzhuSummaryProps) {
  const zhOnly = useChineseOnly();
  const [ending, setEnding] = useState(false);
  const scores = view.history.at(-1)!;
  const piles = scoringPiles(view.completedTricks);
  const ranked = [...SEATS].sort((a, b) => view.totals[a] - view.totals[b]);
  const ready = meta.readyForNextRound.includes(view.seat);
  const waitingFor = meta.seats.filter((s) => !s.isBot && s.connected && !meta.readyForNextRound.includes(s.seat)).map((s) => playerDisplayName(meta, s.seat, zhOnly));

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Round summary" data-testid="round-summary">
      <div className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-slate-900 shadow-2xl [@media(max-height:600px)]:p-4">
        <h2 className="text-xl font-black">{zhOnly ? `第${view.roundNumber}局结算` : `Round ${view.roundNumber} complete`}</h2>
        <table className="mt-2 w-full text-sm">
          <thead>
            <tr className="text-xs font-semibold uppercase text-slate-500">
              <th aria-label={zhOnly ? "玩家" : "Player"} />
              <th className="py-1 pl-3 text-right font-semibold" scope="col">
                {zhOnly ? "本局" : "Round"}
              </th>
              <th className="py-1 pl-3 text-right font-semibold" scope="col">
                {zhOnly ? "总分" : "Total"}
              </th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((seat) => (
              <tr key={seat} className="border-t align-top" data-testid={`summary-${seat}`}>
                <th className="w-full py-2 text-left font-normal [@media(max-height:600px)]:py-1.5" scope="row">
                  <span className={seat === view.seat ? "font-bold" : "text-slate-600"}>{playerDisplayName(meta, seat, zhOnly)}</span>
                  <TakenCards cards={piles[seat]!} testId={`summary-taken-${seat}`} className="mt-1 [&_[role=img]]:shadow-sm" />
                </th>
                <td className="whitespace-nowrap py-2 pl-3 text-right tabular-nums">{signed(scores[seat])}</td>
                <td className="whitespace-nowrap py-2 pl-3 text-right text-base font-bold tabular-nums">{signed(view.totals[seat])}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-2 flex items-center justify-between gap-2 border-t pt-3">
          <span className="text-xs text-slate-500">
            {ending
              ? zhOnly
                ? "总分清零，全桌回房间。"
                : "This clears the totals and returns everyone to the lobby."
              : waitingFor.length > 0
                ? zhOnly
                  ? `等待：${waitingFor.join("、")}`
                  : `Waiting for: ${waitingFor.join(", ")}`
                : zhOnly
                  ? "即将开始…"
                  : "Starting…"}
          </span>
          <span className="flex shrink-0 gap-2">
            {onEndGame && (
              <button
                type="button"
                className={`btn ${ending ? "bg-rose-700 text-white hover:bg-rose-600" : "btn-light border border-slate-300"}`}
                onClick={() => (ending ? onEndGame() : setEnding(true))}
                data-testid="end-game"
              >
                {zhOnly ? <Zh>结束游戏</Zh> : "End game"}
              </button>
            )}
            <button type="button" className="btn btn-gold" disabled={ready} onClick={onContinue} data-testid="continue-round" autoFocus>
              {zhOnly ? (ready ? <Zh>已准备</Zh> : <Zh>继续</Zh>) : ready ? "Ready" : "Continue"}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
