import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { StandardCard } from "@shengji/game-engine";
import { buzz } from "../../ui/gongzhu";
import { cardText } from "../../ui/labels";
import { useChineseOnly } from "../../ui/locale";
import { sfx } from "../../ui/sfx";
import { GongzhuCard } from "./GongzhuCard";

export interface GongzhuHandProps {
  cards: StandardCard[];
  raised: string | null;
  onRaise: (cardId: string | null) => void;
  /** `from` is the card's centre on screen, so the table can continue its flight from there. */
  onPlay: (card: StandardCard, from: { x: number; y: number }) => void;
  myTurn: boolean;
  /** Cards that may be played now; null when it is not this player's turn. */
  legal: ReadonlySet<string> | null;
  onIllegal: (card: StandardCard) => void;
  /** The card that was just refused; the nonce restarts its shake. */
  refused: { id: string; nonce: number } | null;
}

interface Gesture {
  pointerId: number;
  x: number;
  y: number;
  card: StandardCard;
  wasRaised: boolean;
  scrubbed: boolean;
  dragging: boolean;
  lastY: number;
  lastT: number;
  /** Vertical speed in px/ms; negative is up. */
  vy: number;
}

/** Past this many px upward, letting go plays the card. */
const PLAY_DISTANCE = 64;

/**
 * The hand is one touch surface: tap raises a card, sliding sideways runs the
 * raise along the fan, and a second tap or a flick upward plays it. All
 * thirteen cards fit a phone without scrolling.
 */
export function GongzhuHand({ cards, raised, onRaise, onPlay, myTurn, legal, onIllegal, refused }: GongzhuHandProps) {
  const zhOnly = useChineseOnly();
  const box = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const gesture = useRef<Gesture | null>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);

  // Position in "steps" from the left, with a little air between suits.
  const slots: number[] = [];
  cards.forEach((c, i) => slots.push(i === 0 ? 0 : slots[i - 1]! + (cards[i - 1]!.suit === c.suit ? 1 : 1.3)));
  const span = Math.max(1, slots.at(-1) ?? 1);

  const playable = (card: StandardCard) => legal === null || legal.has(card.id);

  const cardAt = (clientX: number): StandardCard | undefined => {
    const x = clientX - box.current!.getBoundingClientRect().left;
    return cards.filter((c) => (buttons.current.get(c.id)?.offsetLeft ?? 0) <= x).at(-1) ?? cards[0];
  };

  const raise = (card: StandardCard) => {
    if (raised === card.id) return;
    sfx.select();
    buzz(5);
    onRaise(card.id);
  };

  const play = (card: StandardCard) => {
    const rect = buttons.current.get(card.id)!.getBoundingClientRect();
    onPlay(card, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  };

  /** A tap (or Enter) on a card: raise it, then play it. */
  const tap = (card: StandardCard, wasRaised: boolean) => {
    if (!playable(card)) onIllegal(card);
    else if (!wasRaised) raise(card);
    else if (myTurn) play(card);
    else onRaise(null);
  };

  const onPointerDown = (e: PointerEvent) => {
    const card = e.button === 0 ? cardAt(e.clientX) : undefined;
    if (!card || gesture.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, card, wasRaised: raised === card.id, scrubbed: false, dragging: false, lastY: e.clientY, lastT: e.timeStamp, vy: 0 };
    if (playable(card)) raise(card);
  };

  const onPointerMove = (e: PointerEvent) => {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (e.timeStamp > g.lastT) g.vy = (e.clientY - g.lastY) / (e.timeStamp - g.lastT);
    g.lastY = e.clientY;
    g.lastT = e.timeStamp;
    if (!g.dragging && myTurn && playable(g.card) && dy < -14 && -dy > Math.abs(dx)) g.dragging = true;
    if (g.dragging) return setDrag({ id: g.card.id, dx, dy });
    if (!g.scrubbed && Math.abs(dx) < 8) return;
    g.scrubbed = true;
    const over = cardAt(e.clientX);
    if (over && over !== g.card && playable(over)) {
      g.card = over;
      // A drag upward from here starts at the finger, not where the slide began.
      g.x = e.clientX;
      g.y = e.clientY;
      raise(over);
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    gesture.current = null;
    const dy = e.clientY - g.y;
    if (g.dragging && (dy < -PLAY_DISTANCE || (g.vy < -0.5 && dy < -20))) play(g.card);
    else if (!g.dragging && !g.scrubbed && (g.wasRaised || !playable(g.card))) tap(g.card, g.wasRaised);
    setDrag(null);
  };

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const next = cards[index + step];
    if (step !== 0 && next) buttons.current.get(next.id)?.focus();
  };

  return (
    <div
      ref={box}
      className="gz-hand relative mx-auto w-full max-w-3xl select-none"
      role="group"
      aria-label={zhOnly ? "你的手牌" : "Your hand"}
      data-testid="hand"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        gesture.current = null;
        setDrag(null);
      }}
    >
      {cards.map((card, i) => {
        const up = raised === card.id;
        const dragged = drag?.id === card.id ? drag : null;
        const from = slots[i]! - span / 2;
        const tilt = cards.length > 1 ? (slots[i]! / span) * 2 - 1 : 0;
        const armed = dragged !== null && dragged.dy < -PLAY_DISTANCE;
        return (
          <button
            key={card.id}
            ref={(el) => {
              if (el) buttons.current.set(card.id, el);
              else buttons.current.delete(card.id);
            }}
            type="button"
            className={`gz-hand-card ${dragged ? "gz-dragged" : ""}`}
            style={
              {
                "--slot": from.toFixed(3),
                "--span": span,
                "--deal": i,
                "--x": `${dragged?.dx ?? 0}px`,
                "--y": `${dragged ? dragged.dy - 34 : up ? -34 : tilt * tilt * 9 + (legal && !playable(card) ? 7 : 0)}px`,
                "--tilt": `${up ? 0 : tilt * 5}deg`,
                "--grow": armed ? 1.16 : up ? 1.08 : 1,
                zIndex: up || dragged ? 30 : i,
              } as CSSProperties
            }
            aria-pressed={up}
            aria-label={cardText(card, zhOnly)}
            aria-disabled={!playable(card)}
            data-card-id={card.id}
            // Pointer input is handled above; only keyboard and assistive clicks land here.
            onClick={(e) => e.detail === 0 && tap(card, up)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            <span
              key={refused?.id === card.id ? refused.nonce : "card"}
              className={`block h-full w-full rounded-lg ${refused?.id === card.id ? "card-reject" : ""} ${up ? "ring-[3px] ring-amber-300 shadow-[0_0_18px_rgba(252,211,77,0.65)]" : ""}`}
            >
              <GongzhuCard card={card} dimmed={legal !== null && !playable(card)} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
