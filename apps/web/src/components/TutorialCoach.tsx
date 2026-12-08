import { useState } from "react";
import { chooseBotCommand, createSeededRng, type PlayerGameView, type Seat } from "@shengji/game-engine";
import type { TableMeta } from "@shengji/shared";
import { seatName } from "../ui/labels";
import { tutorialTip } from "../ui/tutorial";
import { CoachFace } from "./Avatar";

export interface TutorialCoachProps {
  view: PlayerGameView;
  meta: TableMeta;
  /** Select these cards in the hand (the player still decides whether to play them). */
  onSuggest: (cardIds: string[]) => void;
  /** Where the speech bubble opens relative to the coach's face. */
  bubbleSide: "right" | "below";
}

/** Tutorial coaching: a face in the corner that speaks in a bubble; click the face to show or hide it. */
export function TutorialCoach({ view, meta, onSuggest, bubbleSide }: TutorialCoachProps) {
  const [open, setOpen] = useState(true);
  // Tip title seen when the bubble was closed; a different one means there is unread advice.
  const [seenTitle, setSeenTitle] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState(0);
  const nameOf = (seat: Seat) => meta.seats[seat]?.name ?? seatName(seat);
  const tip = tutorialTip(view, nameOf);
  const title = /[.!?]$/.test(tip.title) ? tip.title : `${tip.title}.`;
  const unread = !open && seenTitle !== title;
  const canSuggest =
    (view.phase === "PLAYING" && view.turn === view.seat && view.currentTrick !== null) || (view.phase === "DEALER_BURY" && view.dealer === view.seat);

  // The same simple strategy the bots use, computed from this player's own view only.
  const suggest = () => {
    const command = chooseBotCommand(view, createSeededRng(`suggest-${view.revision}-${suggestions}`), { declareChance: 0, throwChance: 0 });
    setSuggestions((n) => n + 1);
    if (command?.type === "PLAY_CARDS" || command?.type === "BURY_CARDS") onSuggest(command.cardIds);
  };
  const close = () => {
    setSeenTitle(title);
    setOpen(false);
  };

  const right = bubbleSide === "right";
  return (
    <div className="pointer-events-auto relative">
      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open}
        aria-label={open ? "Hide coach tips" : "Show coach tips"}
        title={open ? "Hide tips" : "Coach tips"}
        className="relative block h-10 w-10 rounded-full shadow-lg transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-3 focus-visible:outline-sky-300 sm:h-12 sm:w-12"
        data-testid="coach-avatar"
      >
        <CoachFace />
        {unread && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-emerald-950 bg-amber-300" aria-hidden />}
      </button>

      {open && (
        <section
          className={`callout-pop absolute z-40 w-[min(20rem,calc(100vw-1.5rem))] rounded-2xl bg-[#fffaf0] p-3 text-sm leading-snug text-slate-800 shadow-[0_12px_30px_rgba(0,0,0,0.45)] ${
            right ? "left-full top-0 ml-3 origin-top-left" : "left-0 top-full mt-3 origin-top-left"
          }`}
          aria-label="Tutorial coach"
          data-testid="coach"
        >
          {/* tail pointing at the coach's face */}
          <span
            className={`absolute h-3 w-3 rotate-45 bg-[#fffaf0] ${right ? "-left-1.5 top-4" : "-top-1.5 left-4"}`}
            aria-hidden
          />
          <p>
            <strong className="block text-slate-950" data-testid="coach-title">
              {title}
            </strong>
            {tip.text}
          </p>
          {tip.tip && <p className="mt-1.5 text-slate-600">{tip.tip}</p>}
          <div className="mt-2.5 flex items-center justify-end gap-2">
            <button type="button" className="rounded-full px-2.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-900/5 hover:text-slate-800" onClick={close}>
              Hide tips
            </button>
            {canSuggest && (
              <button
                type="button"
                className="rounded-full bg-emerald-800 px-3 py-1 text-xs font-bold text-[#fffaf0] shadow hover:bg-emerald-700"
                onClick={(event) => {
                  event.currentTarget.blur(); // so Enter plays the suggestion instead of pressing this again
                  suggest();
                }}
                data-testid="coach-suggest"
              >
                Suggest a move
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
