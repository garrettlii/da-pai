import { useState } from "react";
import { chooseBotCommand, createSeededRng, type PlayerGameView, type Seat } from "@shengji/game-engine";
import type { TableMeta } from "@shengji/shared";
import { seatName } from "../ui/labels";
import { tutorialTip } from "../ui/tutorial";

export interface TutorialCoachProps {
  view: PlayerGameView;
  meta: TableMeta;
  /** Select these cards in the hand (the player still decides whether to play them). */
  onSuggest: (cardIds: string[]) => void;
  /** A strip under the header (narrow screens) or a sidebar panel (wide screens). */
  layout: "strip" | "panel";
}

/** Tutorial coaching: what is going on, what to do next, and an optional suggested move. */
export function TutorialCoach({ view, meta, onSuggest, layout }: TutorialCoachProps) {
  const [hidden, setHidden] = useState(false);
  const [suggestions, setSuggestions] = useState(0);
  const nameOf = (seat: Seat) => meta.seats[seat]?.name ?? seatName(seat);
  const tip = tutorialTip(view, nameOf);
  const title = /[.!?]$/.test(tip.title) ? tip.title : `${tip.title}.`;
  const canSuggest =
    (view.phase === "PLAYING" && view.turn === view.seat && view.currentTrick !== null) || (view.phase === "DEALER_BURY" && view.dealer === view.seat);

  // The same simple strategy the bots use, computed from this player's own view only.
  const suggest = () => {
    const command = chooseBotCommand(view, createSeededRng(`suggest-${view.revision}-${suggestions}`), { declareChance: 0, throwChance: 0 });
    setSuggestions((n) => n + 1);
    if (command?.type === "PLAY_CARDS" || command?.type === "BURY_CARDS") onSuggest(command.cardIds);
  };

  const badge = <span className="mt-0.5 shrink-0 rounded bg-sky-300 px-1.5 text-xs font-bold uppercase tracking-wide text-sky-950">Coach</span>;
  const hideButton = (
    <button type="button" className="btn-xs" onClick={() => setHidden(true)}>
      Hide tips
    </button>
  );
  const suggestButton = canSuggest && (
    <button
      type="button"
      className="btn-xs bg-sky-300/90 text-sky-950 hover:bg-sky-200"
      onClick={(event) => {
        event.currentTarget.blur(); // so Enter plays the suggestion instead of pressing this again
        suggest();
      }}
      data-testid="coach-suggest"
    >
      Suggest a move
    </button>
  );

  if (hidden) {
    return (
      <div className={layout === "strip" ? "flex justify-end bg-sky-950/60 px-4 py-1 text-xs" : "rounded-xl bg-sky-950/60 px-3 py-2 text-xs"}>
        <button type="button" className="underline" onClick={() => setHidden(false)} data-testid="coach-show">
          Show tutorial tips
        </button>
      </div>
    );
  }

  if (layout === "panel") {
    return (
      <section className="space-y-2 rounded-xl bg-sky-950/70 p-3 text-sm text-white" aria-label="Tutorial coach" data-testid="coach">
        <div className="flex items-center justify-between">
          {badge}
          {hideButton}
        </div>
        <p>
          <strong className="block" data-testid="coach-title">
            {title}
          </strong>
          {tip.text}
        </p>
        {tip.tip && <p className="text-sky-100/80">{tip.tip}</p>}
        {suggestButton}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-1 bg-sky-950/70 px-4 py-2 text-xs text-white sm:flex-row sm:items-start sm:gap-3 sm:text-sm" aria-label="Tutorial coach" data-testid="coach">
      <div className="flex min-w-0 flex-1 items-start gap-2 sm:gap-3">
        {badge}
        <div className="max-h-24 min-w-0 flex-1 overflow-y-auto sm:max-h-28">
          <p>
            <strong data-testid="coach-title">{title}</strong> {tip.text}
          </p>
          {tip.tip && <p className="text-sky-100/80">{tip.tip}</p>}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-1">
        {suggestButton}
        {hideButton}
      </div>
    </section>
  );
}
