import { getDeclarationOptions, SUIT_NAME, type DeclarationOption, type PlayerGameView } from "@shengji/game-engine";
import { PlayingCard } from "./PlayingCard";
import { seatName } from "../ui/labels";

const DECLARING_PHASES = new Set(["DEALING_AND_DECLARING", "KITTY_TRUMP_REVEAL", "TRUMP_FINALIZATION"]);

function optionLabel(option: DeclarationOption, overriding: boolean, stealing: boolean): string {
  const suit = SUIT_NAME[option.suit];
  const base = option.kind === "pair" ? (overriding ? `反主 — ${suit} Pair` : `亮主 — ${suit} Pair`) : `亮主 — ${suit}`;
  return stealing ? `${base} · take the deal` : base;
}

export interface DeclarationPanelProps {
  view: PlayerGameView;
  onDeclare: (cardIds: string[]) => void;
  onPass: () => void;
}

/**
 * Current declaration and the player's available 亮主/反主 actions. Declaring
 * is a race, so the buttons act on a single click (no confirmation).
 */
export function DeclarationPanel({ view, onDeclare, onPass }: DeclarationPanelProps) {
  const declaring = DECLARING_PHASES.has(view.phase);
  const options = declaring ? getDeclarationOptions(view.hand, view.declaration, view.levelRank, view.rules) : [];
  const current = view.declaration;
  const passed = view.finalizationPasses.includes(view.seat);
  // 抢庄: declaring takes the deal unless you already hold it (reinforcing your own single).
  const stealing = view.dealerByDeclaration && (current === null || current.seat !== view.seat);
  const lastCall = view.phase === "TRUMP_FINALIZATION" && current === null;

  if (!declaring && !current) return null;

  return (
    <section className="rounded-xl bg-black/25 px-3 py-2 text-white" aria-label="Trump declaration" data-testid="declaration-panel">
      {current ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-emerald-100/80">Declared</span>
          <span className="font-semibold">{seatName(current.seat)}</span>
          <div className="flex gap-1">
            {current.cards.map((card) => (
              <PlayingCard key={card.id} card={card} size="xs" />
            ))}
          </div>
          <span className="rounded bg-white/15 px-2 py-0.5 text-xs">
            {current.kind === "pair"
              ? "Pair — locked"
              : view.trumpLocked
                ? "Single — locked"
                : view.dealerByDeclaration
                  ? "Single — a pair may override and take the deal"
                  : "Single — a pair may override"}
          </span>
        </div>
      ) : (
        declaring && (
          <div className="text-sm text-white/80" data-testid="declaration-hint">
            {lastCall
              ? `Nobody has shown a ${view.levelRank}. Declare now, or the cards are shuffled and dealt again.`
              : view.dealerByDeclaration
                ? `抢庄 — the first player to show a ${view.levelRank} sets trump, takes the kitty and leads; their team defends. Jokers can never declare.`
                : `No trump yet. Reveal a level card (${view.levelRank}) to 亮主. Jokers can never declare.`}
            {view.redeals > 0 && ` (Redeal #${view.redeals})`}
          </div>
        )
      )}

      {declaring && (options.length > 0 || view.phase === "TRUMP_FINALIZATION") && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {options.map((option) => (
            <button
              key={`${option.kind}-${option.suit}`}
              type="button"
              className="btn btn-gold"
              onClick={() => onDeclare(option.cards.map((c) => c.id))}
              title={`Reveal ${option.cards.length === 2 ? "these cards" : "this card"} to everyone (it stays in your hand)`}
              data-testid={`declare-${option.kind}-${option.suit}`}
            >
              {optionLabel(option, current !== null, stealing)}
            </button>
          ))}
          {view.phase === "TRUMP_FINALIZATION" && (
            <button type="button" className="btn btn-ghost" disabled={passed} onClick={onPass} data-testid="pass-declaration">
              {passed ? "Passed" : lastCall ? "Pass" : "Pass (no 反主)"}
            </button>
          )}
          {view.phase === "TRUMP_FINALIZATION" && (
            <span className="text-xs text-white/70">
              {lastCall ? "Last call before a redeal" : "Pair-override window"} · {view.finalizationPasses.length} / 4 passed
            </span>
          )}
        </div>
      )}

    </section>
  );
}
