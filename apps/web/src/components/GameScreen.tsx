import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  analyzeLead,
  getEffectiveSuit,
  sortCardsForDisplay,
  SUIT_NAME,
  validateFollow,
  type Card,
  type PlayerGameView,
  type Seat,
} from "@shengji/game-engine";
import type { TableIntent, TableMeta } from "@shengji/shared";
import type { GameClient } from "../client/types";
import { useGameSnapshot } from "../client/useGameClient";
import { describeEvent, type LogEntry, type Tone } from "../ui/events";
import { isDealUpForGrabs, relativePosition, seatName } from "../ui/labels";
import { useMediaQuery } from "../ui/useMediaQuery";
import { DeclarationPanel } from "./DeclarationPanel";
import { Hand } from "./Hand";
import { KittyRevealPanel } from "./KittyRevealPanel";
import { RoundSummary } from "./RoundSummary";
import { SeatPanel } from "./SeatPanel";
import { StatusBar } from "./StatusBar";
import { TrickArea } from "./TrickArea";
import { TutorialCoach } from "./TutorialCoach";

const TONE_CLASS: Record<Tone, string> = {
  info: "text-white/85",
  good: "text-emerald-200",
  warn: "text-amber-200",
  bad: "text-rose-300",
};

export interface GameScreenProps {
  client: GameClient;
  /** Development tools (local mode only). */
  devPanel?: ReactNode;
  headerExtra?: ReactNode;
  /** Actions offered in the summary once the match is won. */
  matchOverActions?: ReactNode;
  /** Tutorial mode: show the coach strip with tips and move suggestions. */
  tutorial?: boolean;
}

/** Enter submits the selection unless focus is somewhere Enter already means something else. */
function enterSubmitsSelection(event: KeyboardEvent): boolean {
  if (event.key !== "Enter" || event.repeat || event.isComposing) return false;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  const target = event.target instanceof HTMLElement ? event.target : null;
  if (!target) return true;
  if (target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='dialog']")) return false;
  // Other buttons (Play, Pass, a declaration…) keep their own Enter; hand cards submit instead of toggling.
  const button = target.closest("button, a");
  return !button || button.hasAttribute("data-card-id");
}

export function GameScreen({ client, devPanel, headerExtra, matchOverActions, tutorial = false }: GameScreenProps) {
  const snapshot = useGameSnapshot(client);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [banner, setBanner] = useState<{ text: string; tone: Tone } | null>(null);
  const [rejected, setRejected] = useState<{ ids: ReadonlySet<string>; nonce: number } | null>(null);
  const logId = useRef(0);
  const lastSequence = useRef(0);
  const rejectNonce = useRef(0);
  const submitRef = useRef<(() => void) | null>(null);
  // Matches the sidebar's `lg` breakpoint: the tutorial coach sits in the sidebar when there is one.
  const wide = useMediaQuery("(min-width: 64rem)");

  const view = snapshot?.view;
  const meta = snapshot?.meta;

  // Turn public events into log lines and transient banners.
  useEffect(() => {
    if (!snapshot || snapshot.sequence === lastSequence.current) return;
    lastSequence.current = snapshot.sequence;
    const entries: LogEntry[] = [];
    for (const event of snapshot.events) {
      const described = describeEvent(event, snapshot.view, snapshot.meta, snapshot.events);
      if (!described) continue;
      entries.push({ id: ++logId.current, ...described });
      if (["THROW_FAILED", "TRUMP_FINALIZED", "CARDS_PLAYED", "KITTY_REVEAL_STARTED", "DEALER_CHANGED", "NO_DECLARATION_YET", "CARDS_REDEALT"].includes(event.type)) {
        setBanner(described);
      }
    }
    if (entries.length > 0) setLog((prev) => [...prev, ...entries].slice(-60));
  }, [snapshot]);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), 3500);
    return () => clearTimeout(timer);
  }, [banner]);

  useEffect(() => {
    if (!rejected) return;
    const timer = setTimeout(() => setRejected(null), 1000);
    return () => clearTimeout(timer);
  }, [rejected]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!enterSubmitsSelection(event)) return;
      event.preventDefault();
      submitRef.current?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Drop selections for cards that left the hand; reset on phase change.
  const handIds = view?.hand.map((c) => c.id).join(",") ?? "";
  const phase = view?.phase;
  useEffect(() => {
    setSelected((prev) => {
      const ids = new Set(handIds.split(","));
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [handIds]);
  useEffect(() => {
    setSelected(new Set());
    setError(null);
    setRejected(null);
  }, [phase]);

  const ctx = useMemo(() => (view ? { levelRank: view.levelRank, trumpSuit: view.trumpSuit } : null), [view]);
  const sortedHand = useMemo(() => (view && ctx ? sortCardsForDisplay(view.hand, ctx) : []), [view, ctx]);

  if (!snapshot || !view || !meta || !ctx) {
    return <div className="flex h-full items-center justify-center text-white">Connecting…</div>;
  }

  const send = async (intent: TableIntent): Promise<boolean> => {
    const result = await client.send(intent);
    if (!result.ok) {
      setError(result.error.message);
      return false;
    }
    setError(null);
    return true;
  };

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedCards = sortedHand.filter((c) => selected.has(c.id));

  // Play (or bury) the selection; a rejected play shakes the offending cards and keeps them selected.
  const canPlay = view.phase === "PLAYING" && view.turn === view.seat;
  const canBury = view.phase === "DEALER_BURY" && view.dealer === view.seat;
  const submitSelection = async () => {
    if ((!canPlay && !canBury) || selectedCards.length === 0) return;
    if (canBury && selectedCards.length !== view.rules.kittySize) {
      setError(`Select exactly ${view.rules.kittySize} cards to bury (${selectedCards.length} selected).`);
      return;
    }
    const cardIds = selectedCards.map((c) => c.id);
    if (await send({ type: canPlay ? "PLAY_CARDS" : "BURY_CARDS", cardIds })) setSelected(new Set());
    else setRejected({ ids: new Set(cardIds), nonce: ++rejectNonce.current });
  };
  submitRef.current = canPlay || canBury ? () => void submitSelection() : null;
  const seatAt = (position: "top" | "left" | "right"): Seat => ([0, 1, 2, 3] as Seat[]).find((s) => relativePosition(view.seat, s) === position) as Seat;
  const myDeclarationIds = new Set(view.declarationHistory.filter((d) => d.seat === view.seat).flatMap((d) => d.cards.map((c) => c.id)));

  const renderSeat = (position: "top" | "left" | "right") => {
    const seat = seatAt(position);
    return (
      <SeatPanel
        seat={seat}
        info={meta.seats[seat]}
        cardCount={view.handCounts[seat]}
        relation={position === "top" ? "partner" : "opponent"}
        isTurn={view.turn === seat}
        isDealer={view.dealer === seat}
        defending={view.defendingTeam === (seat % 2 === 0 ? "A" : "B")}
        rolesOpen={isDealUpForGrabs(view)}
        orientation={position === "top" ? "horizontal" : "vertical"}
      />
    );
  };

  return (
    // Fixed to the viewport so the hand and action bar never scroll away; the table area scrolls instead.
    <div className="flex h-dvh flex-col overflow-hidden">
      <StatusBar view={view} meta={meta} />
      {headerExtra}
      {tutorial && !wide && <TutorialCoach view={view} meta={meta} onSuggest={(cardIds) => setSelected(new Set(cardIds))} layout="strip" />}
      <div className="flex min-h-0 flex-1">
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Phones: the three other seats share the top row and the trick area gets the full width. */}
          <div className="grid min-h-0 flex-1 grid-cols-3 grid-rows-[auto_1fr] gap-2 overflow-y-auto p-2 sm:grid-cols-[auto_1fr_auto] sm:gap-4 sm:p-4">
            <div className="col-start-2 row-start-1 flex min-w-0 justify-center sm:col-span-3 sm:col-start-1">{renderSeat("top")}</div>
            <div className="col-start-1 row-start-1 flex min-w-0 items-center sm:row-start-2">{renderSeat("left")}</div>
            <div className="col-span-3 col-start-1 row-start-2 flex min-w-0 flex-col gap-2 sm:col-span-1 sm:col-start-2">
              <TrickArea view={view} />
              <div className="flex flex-col gap-2">
                <DeclarationPanel
                  view={view}
                  onDeclare={(cardIds) => void send({ type: "DECLARE_TRUMP", cardIds })}
                  onPass={() => void send({ type: "PASS_DECLARATION" })}
                />
                <KittyRevealPanel view={view} />
              </div>
            </div>
            <div className="col-start-3 row-start-1 flex min-w-0 items-center justify-end sm:row-start-2">{renderSeat("right")}</div>
          </div>

          <ActionBar
            view={view}
            meta={meta}
            selected={selectedCards}
            error={error}
            banner={banner}
            onClear={() => setSelected(new Set())}
            onPlay={() => void submitSelection()}
            onBury={() => void submitSelection()}
          />
          <Hand
            cards={sortedHand}
            selected={selected}
            onToggle={toggle}
            isTrump={(c: Card) => getEffectiveSuit(c, ctx) === "trump"}
            revealedIds={myDeclarationIds}
            rejected={rejected}
            disabled={view.phase === "ROUND_SCORING" || view.phase === "MATCH_COMPLETE"}
          />
        </main>
        <aside className="hidden w-72 shrink-0 flex-col gap-3 overflow-y-auto bg-black/20 p-3 lg:flex">
          {tutorial && wide && <TutorialCoach view={view} meta={meta} onSuggest={(cardIds) => setSelected(new Set(cardIds))} layout="panel" />}
          {devPanel}
          <EventLog entries={log} />
        </aside>
      </div>
      {(view.phase === "ROUND_SCORING" || view.phase === "MATCH_COMPLETE") && (
        <RoundSummary
          view={view}
          meta={meta}
          onContinue={() => void send({ type: "READY_FOR_NEXT_ROUND" })}
          matchOverActions={matchOverActions}
        />
      )}
    </div>
  );
}

function EventLog({ entries }: { entries: LogEntry[] }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Block body on purpose: newer browsers return a Promise from scrollIntoView.
    end.current?.scrollIntoView({ block: "end" });
  }, [entries]);
  return (
    <section className="flex min-h-0 flex-1 flex-col rounded-xl bg-black/25 p-2" aria-label="Game history">
      <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-emerald-100/80">History</h2>
      <div className="flex-1 space-y-1 overflow-y-auto text-sm" aria-live="polite">
        {entries.map((e) => (
          <div key={e.id} className={TONE_CLASS[e.tone]}>
            {e.text}
          </div>
        ))}
        <div ref={end} />
      </div>
    </section>
  );
}

interface ActionBarProps {
  view: PlayerGameView;
  meta: TableMeta;
  selected: Card[];
  error: string | null;
  banner: { text: string; tone: Tone } | null;
  onClear: () => void;
  onPlay: () => void;
  onBury: () => void;
}

function ActionBar({ view, meta, selected, error, banner, onClear, onPlay, onBury }: ActionBarProps) {
  const ctx = { levelRank: view.levelRank, trumpSuit: view.trumpSuit };
  const myTurn = view.turn === view.seat;
  const nameOf = (seat: Seat | null) => (seat === null ? "" : seat === view.seat ? "you" : (meta.seats[seat]?.name ?? seatName(seat)));
  let prompt: ReactNode = null;
  let actions: ReactNode = null;
  let hint: string | null = null;

  if (view.phase === "DEALER_BURY") {
    const size = view.rules.kittySize;
    if (view.seat === view.dealer) {
      prompt = (
        <span>
          Select exactly {size} cards to bury · <strong data-testid="bury-count">{selected.length} / {size} selected</strong>
        </span>
      );
      actions = (
        <button type="button" className="btn btn-gold" disabled={selected.length !== size} onClick={onBury} data-testid="bury-button">
          Bury {size}
        </button>
      );
    } else {
      prompt = `Waiting for ${nameOf(view.dealer)} to bury the kitty…`;
    }
  } else if (view.phase === "PLAYING") {
    const leadPlay = view.currentTrick?.plays[0];
    if (myTurn) {
      if (!leadPlay) {
        prompt = "Your lead: a single, pair, tractor, or a throw (甩牌) from one suit.";
      } else {
        const analysis = analyzeLead(leadPlay.cards, ctx, view.rules);
        if (analysis.ok) {
          const n = analysis.lead.cards.length;
          const suit = analysis.lead.suit === "trump" ? "trump" : SUIT_NAME[analysis.lead.suit];
          prompt = `Follow ${nameOf(leadPlay.seat)}'s ${analysis.lead.kind} with ${n} card${n > 1 ? "s" : ""} (${suit}).`;
          if (selected.length === n) {
            const issue = validateFollow(view.hand, selected, analysis.lead, ctx, view.rules);
            if (issue) hint = issue.message;
          }
        }
      }
      actions = (
        <>
          <button type="button" className="btn btn-light" disabled={selected.length === 0} onClick={onClear}>
            Clear
          </button>
          <button type="button" className="btn btn-gold min-w-28" disabled={selected.length === 0} onClick={onPlay} data-testid="play-button">
            Play{selected.length > 0 ? ` (${selected.length})` : ""}
          </button>
        </>
      );
    } else {
      prompt = `Waiting for ${nameOf(view.turn)}…`;
    }
  } else if (view.phase === "DEALING_AND_DECLARING") {
    prompt = `Dealing… ${view.dealtCount} / ${view.totalToDeal}${
      isDealUpForGrabs(view) ? ` · First to show a ${view.levelRank} takes the kitty and the deal (抢庄)` : ""
    }`;
  } else if (view.phase === "KITTY_TRUMP_REVEAL") {
    prompt = "Revealing the kitty — declare now if you want to set trump first.";
  } else if (view.phase === "TRUMP_FINALIZATION") {
    if (view.trump === null) prompt = `Nobody has shown a ${view.levelRank} — last call to declare, otherwise the cards are redealt.`;
    else if (view.dealerByDeclaration) prompt = "A single was shown — a pair may still override it (反主) and take the deal.";
    else prompt = "A single was declared — a pair may still override it (反主).";
  }

  return (
    <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 bg-black/30 px-4 py-2 text-white" data-testid="action-bar">
      <div className="flex min-w-0 flex-col text-sm">
        <span data-testid="prompt">{prompt}</span>
        {banner && (
          <span className={`font-semibold ${TONE_CLASS[banner.tone]}`} role="status" data-testid="banner">
            {banner.text}
          </span>
        )}
        {hint && !error && <span className="text-amber-200">Hint: {hint}</span>}
        {error && (
          <span className="font-semibold text-rose-300" role="alert" data-testid="error">
            {error}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">{actions}</div>
    </div>
  );
}
