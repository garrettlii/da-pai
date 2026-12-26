import type { ReactNode } from "react";
import { SEATS } from "@shengji/game-engine";
import type { GongzhuView } from "@shengji/game-engine/gongzhu";
import type { TableMeta } from "@shengji/shared";
import { signed } from "../../ui/gongzhu";
import { playerDisplayName } from "../../ui/labels";
import { toggleChineseOnly, useChineseOnly } from "../../ui/locale";
import { ModalShell } from "../TableModals";
import { Bi } from "../Zh";

/** Every finished round, newest first, under the running totals. */
export function ScoreSheet({ view, meta, onClose }: { view: GongzhuView; meta: TableMeta; onClose: () => void }) {
  const zhOnly = useChineseOnly();
  const cell = "px-1 py-1.5 text-center tabular-nums";
  return (
    <ModalShell title={<Bi zh="记分" en="Scores" zhOnly={zhOnly} placement="bottom" />} ariaLabel="Scores" testId="score-sheet" onClose={onClose}>
      <table className="w-full table-fixed text-sm">
        <thead>
          <tr className="text-xs text-white/70">
            <th className="w-10" aria-label={zhOnly ? "局" : "Round"} />
            {SEATS.map((s) => (
              <th key={s} className="truncate px-1 pb-1 font-semibold" scope="col">
                {playerDisplayName(meta, s, zhOnly)}
              </th>
            ))}
          </tr>
          <tr className="border-y border-white/15 text-base font-bold text-amber-200">
            <th className="text-xs font-semibold text-white/70" scope="row">
              {zhOnly ? "总分" : "Total"}
            </th>
            {SEATS.map((s) => (
              <td key={s} className={cell}>
                {signed(view.totals[s])}
              </td>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.history
            .map((round, i) => (
              <tr key={i} className="border-b border-white/10 text-white/85">
                <th className="text-xs font-semibold text-white/50" scope="row">
                  {i + 1}
                </th>
                {SEATS.map((s) => (
                  <td key={s} className={cell}>
                    {signed(round[s])}
                  </td>
                ))}
              </tr>
            ))
            .reverse()}
        </tbody>
      </table>
      {view.history.length === 0 && <p className="pt-3 text-center text-sm text-white/60">{zhOnly ? "第一局还没打完。" : "No finished rounds yet."}</p>}
    </ModalShell>
  );
}

const VALUES: { cards: string; en: string; zh: string }[] = [
  { cards: "Q♠", en: "+100", zh: "+100" },
  { cards: "J♦", en: "−100", zh: "−100" },
  { cards: "A♥  K♥  Q♥  J♥", en: "+50  +40  +30  +20", zh: "+50  +40  +30  +20" },
  { cards: "10♥–5♥", en: "+10 each", zh: "每张 +10" },
  { cards: "All 13 hearts", en: "−200", zh: "−200" },
  { cards: "10♣", en: "doubles the rest, or −50 alone", zh: "其余翻倍；单独 −50" },
];

/** Card values, and on phones the controls that do not fit the header. */
export function InfoModal({ roomControls, onClose }: { roomControls: ReactNode; onClose: () => void }) {
  const zhOnly = useChineseOnly();
  return (
    <ModalShell title={<Bi zh="拱猪" en="Gong Zhu" zhOnly={zhOnly} placement="bottom" />} ariaLabel="Gong Zhu" testId="gongzhu-info" onClose={onClose}>
      <p className="mb-3 text-sm text-white/75">{zhOnly ? "分越低越好。" : "Lowest total wins."}</p>
      <dl className="space-y-1.5 rounded-xl bg-white/5 p-3 text-sm">
        {VALUES.map((v) => (
          <div key={v.cards} className="flex justify-between gap-4 whitespace-pre">
            <dt className="text-white/75">{zhOnly && v.cards.startsWith("All") ? "全部红桃" : v.cards}</dt>
            <dd className="font-semibold">{zhOnly ? v.zh : v.en}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 space-y-3 sm:hidden">
        <button type="button" className="btn-xs rounded-full border border-white/20 px-3 py-1.5 text-xs" onClick={() => toggleChineseOnly()} data-testid="zh-only-toggle-phone">
          {zhOnly ? "纯中文 → 中英" : "中英 → 纯中文"}
        </button>
        <div className="overflow-hidden rounded-xl">{roomControls}</div>
      </div>
    </ModalShell>
  );
}
