import { useEffect, useState } from "react";
import { SEATS, type Seat } from "@shengji/game-engine";
import { scorePile, scoringPiles, type GongzhuView } from "@shengji/game-engine/gongzhu";
import type { TableMeta } from "@shengji/shared";
import { shortName, signed, sortGongzhuHand } from "../../ui/gongzhu";
import { useChineseOnly } from "../../ui/locale";
import { useMediaQuery } from "../../ui/useMediaQuery";
import { PlayerAvatar } from "../Avatar";
import { GongzhuCard } from "./GongzhuCard";

/** Counts from one number to another after a short wait. */
function useCountUp(from: number, to: number, delayMs: number): number {
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [value, setValue] = useState(from);
  useEffect(() => {
    if (reducedMotion) return setValue(to);
    const start = performance.now() + delayMs;
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, Math.max(0, (now - start) / 700));
      setValue(Math.round(from + (to - from) * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [from, to, delayMs, reducedMotion]);
  return value;
}

const paperTone = (n: number) => (n > 0 ? "text-rose-600" : n < 0 ? "text-emerald-700" : "text-slate-500");

export interface GongzhuSummaryProps {
  view: GongzhuView;
  meta: TableMeta;
  onContinue: () => void;
  onEndGame?: () => void;
}

/** After each round: what everyone took, and where the running totals stand. Slides up from the bottom on phones. */
export function GongzhuSummary({ view, meta, onContinue, onEndGame }: GongzhuSummaryProps) {
  const zhOnly = useChineseOnly();
  const [ending, setEnding] = useState(false);
  const scores = view.history.at(-1)!;
  const piles = scoringPiles(view.completedTricks);
  const nameOf = (seat: Seat) => (seat === view.seat ? (zhOnly ? "你" : "You") : shortName(meta, seat, zhOnly));
  const pigSeat = SEATS.find((s) => scorePile(piles[s]!).pig)!;
  const sweeper = SEATS.find((s) => scorePile(piles[s]!).allHearts);
  const ranked = [...SEATS].sort((a, b) => view.totals[a] - view.totals[b]);
  const ready = meta.readyForNextRound.includes(view.seat);
  const waiting = meta.seats.filter((s) => !s.isBot && s.connected && !meta.readyForNextRound.includes(s.seat)).map((s) => nameOf(s.seat));

  const headline =
    sweeper !== undefined
      ? zhOnly
        ? `💖 ${nameOf(sweeper)}全红！`
        : `💖 ${nameOf(sweeper)} took every heart!`
      : zhOnly
        ? `🐷 ${nameOf(pigSeat)}吃了猪`
        : `🐷 ${nameOf(pigSeat)} got the pig`;

  return (
    <div className="gz-backdrop fixed inset-0 z-40 flex items-end justify-center bg-black/55 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Round summary" data-testid="round-summary">
      <div className="gz-sheet flex max-h-[97dvh] w-full max-w-lg flex-col rounded-t-3xl bg-[#fffdf5] text-slate-900 shadow-2xl sm:rounded-3xl">
        <div className="px-5 pt-4">
          <div className="flex min-h-8 items-center justify-between gap-3 text-xs font-semibold text-slate-500">
            {zhOnly ? `第${view.roundNumber}局结束` : `Round ${view.roundNumber}`}
            {onEndGame && (
              <button
                type="button"
                className={`touch-manipulation rounded-full px-3 py-1.5 text-right ${ending ? "bg-rose-600 text-white" : "bg-slate-200 text-slate-700"}`}
                onClick={() => (ending ? onEndGame() : setEnding(true))}
                data-testid="end-game"
              >
                {ending ? (zhOnly ? "总分清零，全桌回房间？" : "Clear totals and return to the lobby?") : zhOnly ? "结束游戏" : "End game"}
              </button>
            )}
          </div>
          <h2 className="text-2xl font-black">{headline}</h2>
        </div>

        <ol className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-2 [@media(max-height:600px)]:space-y-1 [@media(max-height:600px)]:py-1">
          {ranked.map((seat, rank) => (
            <SummaryRow
              key={seat}
              rank={rank}
              name={nameOf(seat)}
              avatar={<PlayerAvatar avatar={meta.seats[seat]?.avatar} isBot={meta.seats[seat]?.isBot} className="h-10 w-10" />}
              pile={piles[seat]!}
              score={scores[seat]}
              total={view.totals[seat]}
              mine={seat === view.seat}
              testId={`summary-${seat}`}
              zhOnly={zhOnly}
            />
          ))}
        </ol>

        <div className="border-t border-slate-200 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <p className={`mb-2 min-h-4 text-center text-xs text-slate-500 ${ready ? "" : "[@media(max-height:600px)]:hidden"}`}>
            {ready && waiting.length > 0
              ? zhOnly
                ? `等待：${waiting.join("、")}`
                : `Waiting for ${waiting.join(", ")}`
              : zhOnly
                ? `下一局由${nameOf(pigSeat)}先出`
                : `${nameOf(pigSeat)} ${pigSeat === view.seat ? "lead" : "leads"} the next round`}
          </p>
          <button type="button" className="btn btn-gold w-full touch-manipulation !rounded-full !py-3 text-base" disabled={ready} onClick={onContinue} data-testid="continue-round" autoFocus>
            {ready ? (zhOnly ? "已准备" : "Ready") : zhOnly ? "下一局" : "Deal the next round"}
          </button>
        </div>
      </div>
    </div>
  );
}

interface SummaryRowProps {
  rank: number;
  name: string;
  avatar: React.ReactNode;
  pile: Parameters<typeof scorePile>[0];
  score: number;
  total: number;
  mine: boolean;
  testId: string;
  zhOnly: boolean;
}

function SummaryRow({ rank, name, avatar, pile, score, total, mine, testId, zhOnly }: SummaryRowProps) {
  const shown = useCountUp(total - score, total, 500 + rank * 120);
  const cards = sortGongzhuHand(pile);
  return (
    <li className={`gz-row flex items-center gap-3 rounded-2xl px-2.5 py-1.5 [@media(max-height:600px)]:py-1 ${mine ? "bg-amber-100" : "bg-slate-100/80"}`} style={{ animationDelay: `${150 + rank * 80}ms` }} data-testid={testId}>
      <span className="relative shrink-0">
        {avatar}
        {rank === 0 && (
          <span className="absolute -left-1.5 -top-2.5 -rotate-12 text-lg" aria-hidden>
            👑
          </span>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-bold">{name}</div>
        {cards.length === 0 ? (
          <div className="text-xs text-slate-500">{zhOnly ? "一张没吃" : "Took nothing"}</div>
        ) : (
          <div className="mt-1 flex pr-4">
            {cards.map((card) => (
              <span key={card.id} className="h-11 min-w-0 shrink basis-8 last:shrink-0">
                <span className="block h-11 w-8">
                  <GongzhuCard card={card} size="xs" />
                </span>
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="shrink-0 text-right leading-tight">
        <div className={`text-xl font-black tabular-nums ${paperTone(shown)}`}>{signed(shown)}</div>
        <div className={`text-xs font-bold tabular-nums ${paperTone(score)}`}>
          {signed(score)} {zhOnly ? "本局" : "this round"}
        </div>
      </div>
    </li>
  );
}

/** Every finished round, newest first, under the running totals. */
export function ScoreSheet({ view, meta }: { view: GongzhuView; meta: TableMeta }) {
  const zhOnly = useChineseOnly();
  const best = Math.min(...view.totals);
  const cell = "px-1 py-1.5 text-center tabular-nums";
  const tone = (n: number) => (n > 0 ? "text-rose-300" : n < 0 ? "text-emerald-300" : "text-white/50");
  return (
    <table className="w-full table-fixed text-sm">
      <thead>
        <tr className="text-xs text-white/70">
          <th className="w-8" aria-label={zhOnly ? "局" : "Round"} />
          {SEATS.map((s) => (
            <th key={s} className="truncate px-1 pb-1 font-semibold" scope="col">
              {s === view.seat ? (zhOnly ? "你" : "You") : shortName(meta, s, zhOnly)}
            </th>
          ))}
        </tr>
        <tr className="border-y border-white/20 text-base font-black">
          <th scope="row">Σ</th>
          {SEATS.map((s) => (
            <td key={s} className={`${cell} ${tone(view.totals[s])}`}>
              {signed(view.totals[s])}
              {view.history.length > 0 && view.totals[s] === best && <span className="ml-0.5 text-xs">👑</span>}
            </td>
          ))}
        </tr>
      </thead>
      <tbody>
        {view.history
          .map((round, i) => (
            <tr key={i} className="border-b border-white/10">
              <th className="text-xs font-semibold text-white/50" scope="row">
                {i + 1}
              </th>
              {SEATS.map((s) => (
                <td key={s} className={`${cell} ${tone(round[s])}`}>
                  {signed(round[s])}
                </td>
              ))}
            </tr>
          ))
          .reverse()}
      </tbody>
      {view.history.length === 0 && <caption className="caption-bottom pt-3 text-xs text-white/60">{zhOnly ? "第一局还没打完。" : "Scores appear after the first round."}</caption>}
    </table>
  );
}
