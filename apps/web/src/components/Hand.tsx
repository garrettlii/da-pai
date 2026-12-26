import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Card } from "@shengji/game-engine";
import { PlayingCard } from "./PlayingCard";
import { cardText } from "../ui/labels";
import { useChineseOnly } from "../ui/locale";
import { sfx } from "../ui/sfx";
import { useMediaQuery } from "../ui/useMediaQuery";

export interface HandProps {
  cards: Card[];
  selected: ReadonlySet<string>;
  onToggle: (cardId: string) => void;
  isTrump: (card: Card) => boolean;
  /** Card ids publicly revealed by this player's declaration. */
  revealedIds: ReadonlySet<string>;
  /** Cards from a play the server just rejected; `nonce` restarts the animation on repeat rejections. */
  rejected?: { ids: ReadonlySet<string>; nonce: number } | null;
  disabled?: boolean;
  /** Batch selection update used by drag/swipe and double-click group selection. */
  onSetSelected?: (next: Set<string>) => void;
  /** When provided, inserts a visual gap between cards of different effective suits. */
  getEffectiveSuit?: (card: Card) => string;
  /** Returns the card IDs of the pair/tractor group containing `card` (double-click toggles the whole group). */
  getGroupIds?: (card: Card) => string[];
  /** Distinct level-card tag (`级`) for cards matching the round's level rank. */
  isLevel?: (card: Card) => boolean;
  /** Corner indicator (`底`) for newly picked-up kitty cards during burying. */
  isKitty?: (card: Card) => boolean;
  /** Advisory dim for cards from unplayable suits when following suit. */
  dimmedIds?: ReadonlySet<string>;
  /** Right-click on the hand submits the current selection when ready. */
  onQuickPlay?: () => void;
  /** Point badges on 5, 10 and K. */
  showPoints?: boolean;
  /** Phones: overlap just enough to show the whole hand without scrolling. */
  fitPhone?: boolean;
}

function overlapMarginClass(count: number): string {
  if (count >= 28) return "-ml-10 sm:-ml-[3.75rem]";
  if (count >= 21) return "-ml-9 sm:-ml-[3.35rem]";
  if (count >= 13) return "-ml-7 sm:-ml-11";
  if (count >= 7) return "-ml-6 sm:-ml-8";
  return "-ml-3 sm:-ml-5";
}

function fanCardStyle(
  index: number,
  total: number,
  hoveredIndex: number | null,
  reducedMotion: boolean,
  selected: boolean,
): CSSProperties | undefined {
  if (reducedMotion) return undefined;
  if (total <= 1) return selected ? ({ "--fan-y": "-22px" } as CSSProperties) : undefined;
  const mid = (total - 1) / 2;
  const offset = index - mid;
  const step = Math.min(1.45, 28 / Math.max(1, total - 1));
  const deg = Math.max(-16, Math.min(16, offset * step));
  // Arch upward from the baseline so the fan needs no bottom padding.
  const archPx = total >= 5 ? Math.min(18, Math.pow(Math.abs(offset) / Math.max(1, mid), 2) * 16) - 16 : 0;

  // Selected cards sit clearly above the highest hover pose, so selecting never looks like sinking.
  let rippleLift = selected ? 22 : 0;
  if (!selected && hoveredIndex !== null) {
    const dist = Math.abs(index - hoveredIndex);
    if (dist === 0) rippleLift = 8;
    else if (dist === 1) rippleLift = 5;
    else if (dist === 2) rippleLift = 2.5;
  }

  return {
    "--fan-rotate": `${deg.toFixed(2)}deg`,
    "--fan-y": `${(archPx - rippleLift).toFixed(2)}px`,
  } as CSSProperties;
}

interface DragState {
  mode: "add" | "remove";
  startId: string;
  dragged: boolean;
  working: Set<string>;
}

/**
 * The player's own hand sitting directly on the felt. Sweeping the pointer
 * creates a gentle ripple across neighboring cards; clicking selects/lifts a
 * card; drag/swipe batch-toggles; double-click toggles a pair/tractor.
 */
export function Hand({
  cards,
  selected,
  onToggle,
  isTrump,
  revealedIds,
  rejected = null,
  disabled = false,
  onSetSelected,
  getEffectiveSuit,
  getGroupIds,
  isLevel,
  isKitty,
  dimmedIds,
  onQuickPlay,
  showPoints = true,
  fitPhone = false,
}: HandProps) {
  const zhOnly = useChineseOnly();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    const endDrag = () => {
      const drag = dragRef.current;
      if (!drag) return;
      if (drag.dragged) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
      dragRef.current = null;
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    return () => {
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
    };
  }, []);

  const applyDragCard = (working: Set<string>, cardId: string, mode: "add" | "remove") => {
    const has = working.has(cardId);
    if (mode === "add" && !has) {
      working.add(cardId);
      sfx.select();
      if (!onSetSelected) onToggle(cardId);
    } else if (mode === "remove" && has) {
      working.delete(cardId);
      sfx.select();
      if (!onSetSelected) onToggle(cardId);
    }
  };

  const onPointerDown = (event: React.PointerEvent, cardId: string) => {
    if (disabled || event.button !== 0 || event.pointerType === "touch") return;
    suppressClickRef.current = false;
    dragRef.current = {
      mode: selected.has(cardId) ? "remove" : "add",
      startId: cardId,
      dragged: false,
      working: new Set(selected),
    };
  };

  const onPointerEnter = (cardId: string, index: number) => {
    setHoveredIndex(index);
    const drag = dragRef.current;
    if (!drag || disabled) return;
    if (!drag.dragged && cardId === drag.startId) return;
    if (!drag.dragged) {
      drag.dragged = true;
      suppressClickRef.current = true;
      applyDragCard(drag.working, drag.startId, drag.mode);
    }
    applyDragCard(drag.working, cardId, drag.mode);
    if (onSetSelected) onSetSelected(new Set(drag.working));
  };

  const onCardClick = (cardId: string) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    sfx.select();
    onToggle(cardId);
  };

  const onDoubleClick = (card: Card) => {
    if (disabled || !getGroupIds) return;
    const group = getGroupIds(card);
    if (group.length <= 1) return;
    sfx.select();
    const allSelected = group.every((id) => selected.has(id));
    if (onSetSelected) {
      const next = new Set(selected);
      for (const id of group) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      onSetSelected(next);
    } else {
      for (const id of group) {
        if (allSelected ? selected.has(id) : !selected.has(id)) onToggle(id);
      }
    }
  };

  const onContextMenu = (event: React.MouseEvent) => {
    if (onQuickPlay && !disabled && selected.size > 0) {
      event.preventDefault();
      onQuickPlay();
    }
  };

  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const next = Math.min(cards.length - 1, Math.max(0, index + (event.key === "ArrowRight" ? 1 : -1)));
      refs.current[next]?.focus();
    }
  };

  const cardOverlap = overlapMarginClass(cards.length);
  // Screen width less the hand's padding and one 4rem card, shared between the remaining cards.
  const fitStyle = fitPhone ? ({ "--fit": `min(-1rem, calc((100vw - 6.1rem) / ${Math.max(1, cards.length - 1)} - 4rem))` } as CSSProperties) : undefined;

  return (
    <div
      className="hand-scroll w-full overflow-x-auto overflow-y-visible pt-8 sm:overflow-x-visible sm:pb-3 sm:pt-10"
      style={{ touchAction: "pan-x" }}
      data-testid="hand"
      onContextMenu={onContextMenu}
    >
      <div
        className="mx-auto flex min-h-24 w-max items-end px-4 sm:min-h-[clamp(6.5rem,8.7vw,9.2rem)]"
        role="group"
        aria-label="Your hand"
        onPointerLeave={() => setHoveredIndex(null)}
      >
        {cards.map((card, index) => {
          const isSelected = selected.has(card.id);
          const dimmed = dimmedIds?.has(card.id) ?? false;
          const isRejected = rejected?.ids.has(card.id) ?? false;
          const prev = index > 0 ? cards[index - 1] : undefined;
          const suitBreak = prev !== undefined && getEffectiveSuit !== undefined && getEffectiveSuit(prev) !== getEffectiveSuit(card);
          const marginClass = index === 0 ? "ml-0" : `${suitBreak ? "ml-2 sm:ml-3" : cardOverlap} ${fitPhone ? "max-sm:ml-(--fit)" : ""}`;
          // Phones and reduced motion have no fan: a plain lift. The fan (sm+) carries the lift in --fan-y.
          const poseClass = reducedMotion
            ? isSelected
              ? "-translate-y-7"
              : "hover:-translate-y-1.5"
            : `${isSelected ? "max-sm:-translate-y-7" : ""} sm:[rotate:var(--fan-rotate,0deg)] sm:[translate:0_var(--fan-y,0px)]`;
          return (
            <button
              key={card.id}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="button"
              data-card-id={card.id}
              aria-pressed={isSelected}
              aria-label={`${cardText(card, zhOnly)}${isSelected ? (zhOnly ? ", 已选" : ", selected") : ""}`}
              disabled={disabled}
              style={{ ...fanCardStyle(index, cards.length, hoveredIndex, reducedMotion, isSelected), ...fitStyle }}
              onPointerDown={(e) => onPointerDown(e, card.id)}
              onPointerEnter={() => onPointerEnter(card.id, index)}
              onClick={() => onCardClick(card.id)}
              onDoubleClick={() => onDoubleClick(card)}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={`card-enter relative ${marginClass} hover:z-40 origin-bottom rounded-lg transition-[transform,translate,rotate] duration-150 ease-out motion-reduce:transition-none focus-visible:z-20 focus-visible:outline focus-visible:outline-3 focus-visible:outline-sky-300 ${poseClass} ${
                disabled ? "cursor-default" : "cursor-pointer"
              }`}
            >
              <span
                key={isRejected ? `reject-${rejected?.nonce}` : "card"}
                className={`${isRejected ? "card-reject" : "block"} rounded-lg ${
                  isSelected ? "ring-[3px] ring-amber-300 shadow-[0_0_16px_rgba(252,211,77,0.7)]" : ""
                }`}
                data-rejected={isRejected || undefined}
              >
                <PlayingCard
                  card={card}
                  size="lg"
                  trumpMark={isTrump(card)}
                  isLevel={isLevel ? isLevel(card) : false}
                  isKitty={isKitty ? isKitty(card) : false}
                  highlight={revealedIds.has(card.id) ? "level" : null}
                  dimmed={!fitPhone && dimmed}
                  // Tightly overlapped cards must stay opaque, or the suit beneath shows through.
                  className={fitPhone && dimmed ? "brightness-[0.62]" : ""}
                  showPoints={showPoints}
                />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
