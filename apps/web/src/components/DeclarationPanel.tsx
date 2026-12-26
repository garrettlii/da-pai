import { useEffect, useState, type ReactNode } from "react";
import type { PlayerGameView } from "@shengji/game-engine";
import { DEFAULT_TIMING, type TableMeta } from "@shengji/shared";
import { PlayingCard } from "./PlayingCard";
import { playerDisplayName, stealTarget } from "../ui/labels";
import { useChineseOnly } from "../ui/locale";
import { Zh } from "./Zh";

const DECLARING_PHASES = new Set(["DEALING_AND_DECLARING", "KITTY_TRUMP_REVEAL", "TRUMP_FINALIZATION"]);

function FinalizationCountdown({ resetKey, durationMs }: { resetKey: string; durationMs: number }) {
  const [shrinking, setShrinking] = useState(false);

  useEffect(() => {
    setShrinking(false);
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setShrinking(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [resetKey]);

  return (
    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15" aria-hidden data-testid="finalization-countdown">
      <div
        className="h-full rounded-full bg-amber-300/90"
        style={{
          width: shrinking ? "0%" : "100%",
          transition: shrinking ? `width ${durationMs}ms linear` : "none",
        }}
      />
    </div>
  );
}

export interface DeclarationPanelProps {
  view: PlayerGameView;
  meta?: TableMeta;
  onPass: () => void;
}

/**
 * Current declaration, hints and the finalization Pass. Declaring itself is done
 * from the hand: select a level card (or pair), then 亮主 in the action bar.
 */
export function DeclarationPanel({ view, meta, onPass }: DeclarationPanelProps) {
  const zhOnly = useChineseOnly();
  const declaring = DECLARING_PHASES.has(view.phase);
  const current = view.declaration;
  const passed = view.finalizationPasses.includes(view.seat);
  const lastCall = view.phase === "TRUMP_FINALIZATION" && current === null;
  const declarerName = current ? playerDisplayName(meta, current.seat, zhOnly) : null;

  // Once trump is settled the status bar shows it; keep the felt clear during play.
  if (!declaring) return null;

  let hintNode: ReactNode = null;
  if (!current && declaring) {
    if (zhOnly) {
      hintNode = lastCall ? (
        <>
          无人亮 {stealTarget(view, true)}。现在可<Zh>亮主</Zh>，否则将重新洗牌发牌。
        </>
      ) : view.dealerByDeclaration ? (
        <>
          <Zh>抢庄</Zh> — 先亮出 {stealTarget(view, true)} 者定主拿<Zh>底牌</Zh>并领出首轮。大小王不能<Zh>亮主</Zh>。
        </>
      ) : (
        <>
          尚未定主。选中手中的<Zh>级牌</Zh> ({view.levelRank}) 再点<Zh>亮主</Zh>。大小王不能<Zh>亮主</Zh>。
        </>
      );
    } else {
      hintNode = lastCall ? (
        `Nobody has shown a ${stealTarget(view)}. Declare now, or the cards are shuffled and dealt again.`
      ) : view.dealerByDeclaration ? (
        <>
          <Zh>抢庄</Zh> — the first player to select a {stealTarget(view)} and press Declare sets trump, takes the kitty and leads. Jokers can never declare.
        </>
      ) : (
        <>
          No trump yet. Select a level card ({view.levelRank}) in your hand, then press Declare (<Zh>亮主</Zh>). Jokers can never declare.
        </>
      );
    }
  }

  return (
    <section
      // Phones: the hint-only state repeats the prompt pill and the coach, so keep the felt clear.
      className={`rounded-xl bg-black/25 px-3 py-2 text-white ${!current && view.phase !== "TRUMP_FINALIZATION" ? "max-sm:hidden" : ""}`}
      aria-label="Trump declaration" data-testid="declaration-panel">
      {current ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-emerald-100/80">
            {zhOnly ? <Zh>亮主</Zh> : "Declared"}
          </span>
          <span className="font-semibold">{declarerName}</span>
          <div className="flex gap-1">
            {current.cards.map((card) => (
              <PlayingCard key={card.id} card={card} size="xs" isLevel />
            ))}
          </div>
          <span className="rounded bg-white/15 px-2 py-0.5 text-xs">
            {zhOnly ? (
              current.kind === "pair" ? (
                <Zh>对子已锁</Zh>
              ) : view.trumpLocked ? (
                <>
                  <Zh>单张亮主</Zh> · <Zh>已锁定</Zh>
                </>
              ) : view.dealerByDeclaration ? (
                <>
                  <Zh>单张</Zh> — <Zh>对子</Zh>可<Zh>反主</Zh>并<Zh>抢庄</Zh>
                </>
              ) : (
                <>
                  <Zh>单张</Zh> — <Zh>对子</Zh>可<Zh>反主</Zh>
                </>
              )
            ) : current.kind === "pair" ? (
              "Pair — locked"
            ) : view.trumpLocked ? (
              "Single — locked"
            ) : view.dealerByDeclaration ? (
              "Single — a pair may override and take the deal"
            ) : (
              "Single — a pair may override"
            )}
          </span>
        </div>
      ) : (
        declaring && (
          <div className="text-sm text-white/80" data-testid="declaration-hint">
            {hintNode}
            {view.redeals > 0 && (zhOnly ? `（第${view.redeals}次重发）` : ` (Redeal #${view.redeals})`)}
          </div>
        )
      )}

      {view.phase === "TRUMP_FINALIZATION" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {view.phase === "TRUMP_FINALIZATION" && (
            <button type="button" className="btn btn-ghost" disabled={passed} onClick={onPass} data-testid="pass-declaration">
              {zhOnly ? (
                passed ? (
                  "已过"
                ) : lastCall ? (
                  <Zh>过</Zh>
                ) : (
                  <>
                    <Zh>过</Zh> (<Zh>不反主</Zh>)
                  </>
                )
              ) : passed ? (
                "Passed"
              ) : lastCall ? (
                "Pass"
              ) : (
                <>
                  Pass (no <Zh>反主</Zh>)
                </>
              )}
            </button>
          )}
          {view.phase === "TRUMP_FINALIZATION" && (
            <span className="text-xs text-white/70">
              {zhOnly ? (
                <>
                  {lastCall ? "重发前最后亮主机会" : "反主窗口"} · {view.finalizationPasses.length} / 4 已过
                </>
              ) : (
                <>
                  {lastCall ? "Last call before a redeal" : "Pair-override window"} · {view.finalizationPasses.length} / 4 passed
                </>
              )}
            </span>
          )}
        </div>
      )}

      {view.phase === "TRUMP_FINALIZATION" && (
        <FinalizationCountdown
          resetKey={`${view.roundNumber}-${view.redeals}-${view.declarationHistory.length}`}
          durationMs={DEFAULT_TIMING.finalizationWindowMs}
        />
      )}
    </section>
  );
}
