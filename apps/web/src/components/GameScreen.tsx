import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  analyzeLead,
  getEffectiveSuit,
  isLevelCard,
  isPair,
  isTractor,
  responseKey,
  sortCardsForDisplay,
  SUIT_NAME,
  SUIT_SYMBOL,
  totalPoints,
  validateFollow,
  type Card,
  type GamePhase,
  type PlayerGameView,
  type Seat,
  getDeclarationOptions,
  type DeclarationOption,
} from "@shengji/game-engine";
import type { TableIntent, TableMeta } from "@shengji/shared";
import type { GameClient } from "../client/types";
import { useGameSnapshot } from "../client/useGameClient";
import { describeEvent, type LogEntry, type Tone } from "../ui/events";
import { describeSelectionLead, findMatchingGroupIds, getInSuitFollowIds, getUnplayableIdsForFollow } from "../ui/handHelpers";
import { isDealUpForGrabs, playerDisplayName, relativePosition, stealTarget, SUIT_NAME_ZH } from "../ui/labels";
import { useChineseOnly } from "../ui/locale";
import { sfx, type PlaySfxKind } from "../ui/sfx";
import { useMediaQuery } from "../ui/useMediaQuery";
import { DeclarationPanel } from "./DeclarationPanel";
import { Hand } from "./Hand";
import { KittyRevealPanel } from "./KittyRevealPanel";
import { RoundSummary } from "./RoundSummary";
import { SeatPanel } from "./SeatPanel";
import { ReactionMenu, type ActiveReaction } from "./ReactionMenu";
import { StatusBar } from "./StatusBar";
import { YourSeatPlaque } from "./TableAnchors";
import { BuriedKittyModal, HistoryDrawer, LastTrickModal } from "./TableModals";
import { TrickArea } from "./TrickArea";
import { TutorialCoach } from "./TutorialCoach";
import { Zh } from "./Zh";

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
  /** Host-only callback to enable or disable move history for the room. */
  onToggleHistoryEnabled?: (allow: boolean) => void;
}

const DECLARING_PHASES = new Set(["DEALING_AND_DECLARING", "KITTY_TRUMP_REVEAL", "TRUMP_FINALIZATION"]);

/** The declaration the selected cards make (one level card, or an identical pair), if it is currently allowed. */
function matchDeclaration(selected: readonly Card[], options: readonly DeclarationOption[]): DeclarationOption | null {
  const [a, b] = selected;
  if (!a || selected.length > 2) return null;
  if (b && (b.kind !== "standard" || a.kind !== "standard" || a.suit !== b.suit || a.rank !== b.rank)) return null;
  const kind = b ? "pair" : "single";
  return options.find((o) => o.kind === kind && o.cards.some((c) => c.kind === "standard" && a.kind === "standard" && c.suit === a.suit && c.rank === a.rank)) ?? null;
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

function detectPlaySfxKind(
  cards: readonly Card[],
  leadEvent: boolean,
  view: PlayerGameView,
): PlaySfxKind {
  const ctx = { levelRank: view.levelRank, trumpSuit: view.trumpSuit };
  if (!leadEvent) {
    const leadPlay = view.currentTrick?.plays[0] ?? view.completedTricks.at(-1)?.plays[0];
    if (leadPlay) {
      const leadRes = analyzeLead(leadPlay.cards, ctx, view.rules);
      if (leadRes.ok && leadRes.lead.suit !== "trump") {
        const key = responseKey(cards, leadRes.lead, ctx, view.rules);
        if (key?.trump) return "ruff";
      }
    }
  }
  if (isTractor(cards, ctx, view.rules)) return "tractor";
  if (isPair(cards, view.rules)) return "pair";
  if (leadEvent && cards.length > 1) return "throw";
  return "single";
}

export function GameScreen({
  client,
  devPanel,
  headerExtra,
  matchOverActions,
  tutorial = false,
  onToggleHistoryEnabled,
}: GameScreenProps) {
  const snapshot = useGameSnapshot(client);
  const zhOnly = useChineseOnly();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [banner, setBanner] = useState<{ text: string; zhText: string; tone: Tone } | null>(null);
  const [rejected, setRejected] = useState<{ ids: ReadonlySet<string>; nonce: number } | null>(null);
  const [showLastTrick, setShowLastTrick] = useState(false);
  const [showBuriedKitty, setShowBuriedKitty] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showDevTools, setShowDevTools] = useState(false);
  const [prevPhase, setPrevPhase] = useState<GamePhase | undefined>(undefined);
  const [delayingSummary, setDelayingSummary] = useState(false);
  const [kittyIds, setKittyIds] = useState<Set<string>>(new Set());
  const [reactions, setReactions] = useState<Partial<Record<Seat, ActiveReaction>>>({});
  const logId = useRef(0);
  const lastSequence = useRef(0);
  const rejectNonce = useRef(0);
  const reactionNonce = useRef(0);
  const reactionTimers = useRef<Partial<Record<Seat, number>>>({});
  const submitRef = useRef<(() => void) | null>(null);
  const prevHandIdsRef = useRef<Set<string>>(new Set());
  const prevTurnRef = useRef<{ phase: GamePhase | undefined; turn: Seat | null | undefined }>({
    phase: undefined,
    turn: undefined,
  });
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const isDesktop = useMediaQuery("(min-width: 640px)");

  const view = snapshot?.view;
  const meta = snapshot?.meta;

  const phase = view?.phase;
  if (phase !== prevPhase) {
    setPrevPhase(phase);
    const fromPlaying = prevPhase === "PLAYING";
    const toSummary = phase === "ROUND_SCORING" || phase === "MATCH_COMPLETE";
    if (fromPlaying && toSummary && !reducedMotion && (view?.completedTricks.length ?? 0) > 0) {
      setDelayingSummary(true);
      setBanner(
        view?.roundResult?.attackersWonFinalTrick
          ? { text: "抠底! Kitty ×2!", zhText: "抠底！底牌翻倍 ×2！", tone: "warn" }
          : { text: "Final trick!", zhText: "最后一轮！", tone: "info" },
      );
    } else {
      setDelayingSummary(false);
    }
    if (phase === "DEALER_BURY" && prevPhase !== undefined && view && view.seat === view.dealer && prevHandIdsRef.current.size > 0) {
      setKittyIds(new Set(view.hand.filter((c) => !prevHandIdsRef.current.has(c.id)).map((c) => c.id)));
    } else if (phase !== "DEALER_BURY") {
      setKittyIds(new Set());
    }
    if (phase === "DEALING_AND_DECLARING") {
      setShowLastTrick(false);
      setShowBuriedKitty(false);
    }
  }

  useEffect(() => {
    if (!delayingSummary) return;
    const timer = setTimeout(() => setDelayingSummary(false), 1200);
    return () => clearTimeout(timer);
  }, [delayingSummary]);

  useEffect(() => {
    if (view && view.phase !== "DEALER_BURY") {
      prevHandIdsRef.current = new Set(view.hand.map((c) => c.id));
    }
  }, [view]);

  // Turn public events into log lines, transient banners, and SFX.
  useEffect(() => {
    if (!snapshot || snapshot.sequence === lastSequence.current) return;
    lastSequence.current = snapshot.sequence;
    const entries: LogEntry[] = [];
    let dealTickCount = 0;

    for (const event of snapshot.events) {
      if (event.type === "CARD_DEALT") {
        dealTickCount++;
        continue;
      }
      if (event.type === "TRUMP_DECLARED") sfx.declare(event.declaration.kind);
      else if (event.type === "REVOLTED") sfx.declare("pair");
      else if (event.type === "THROW_FAILED") sfx.reject();
      else if (event.type === "CARDS_PLAYED") {
        const failed = snapshot.events.some((e) => e.type === "THROW_FAILED" && e.seat === event.seat);
        if (!failed) sfx.play(detectPlaySfxKind(event.cards, event.lead, snapshot.view));
      } else if (event.type === "TRICK_COMPLETED") {
        // Sync with TrickArea's "beat" pause so the chime lands with the visual burst.
        const mine = event.winner % 2 === snapshot.view.seat % 2;
        const pts = event.attackersWon ? event.points : 0;
        window.setTimeout(() => {
          sfx.trickWon(mine);
          if (pts > 0) sfx.points(pts);
        }, 520);
      } else if (event.type === "ROUND_ENDED" && event.result.attackersWonFinalTrick && event.result.kittyBonus > 0) {
        sfx.kittyCapture();
      } else if (event.type === "MATCH_WON") {
        sfx.victory();
      }

      const described = describeEvent(event, snapshot.view, snapshot.meta, snapshot.events);
      if (!described) continue;
      entries.push({ id: ++logId.current, ...described });
      if (
        ["THROW_FAILED", "TRUMP_FINALIZED", "KITTY_REVEAL_STARTED", "DEALER_CHANGED", "NO_DECLARATION_YET", "CARDS_REDEALT", "REVOLTED"].includes(event.type) ||
        (event.type === "CARDS_PLAYED" && described.tone === "good")
      ) {
        setBanner(described);
      }
    }
    if (dealTickCount === 1) sfx.deal();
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

  // Subscribe to emoji reactions and auto-clear each seat's bubble after 2.4s.
  useEffect(() => {
    const timers = reactionTimers.current;
    const unsub = client.subscribeReactions?.((incoming) => {
      sfx.reaction(incoming.emoji);
      const nonce = ++reactionNonce.current;
      setReactions((prev) => ({ ...prev, [incoming.seat]: { emoji: incoming.emoji, nonce } }));
      if (timers[incoming.seat] !== undefined) window.clearTimeout(timers[incoming.seat]);
      timers[incoming.seat] = window.setTimeout(() => {
        setReactions((prev) => {
          if (prev[incoming.seat]?.nonce !== nonce) return prev;
          const next = { ...prev };
          delete next[incoming.seat];
          return next;
        });
      }, 2400);
    });
    return () => {
      unsub?.();
      for (const id of Object.values(timers)) {
        if (id !== undefined) window.clearTimeout(id);
      }
    };
  }, [client]);

  // Drop selections for cards that left the hand; reset on phase change.
  const handIds = view?.hand.map((c) => c.id).join(",") ?? "";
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

  // Audible cue when the active turn lands on the local player during burying or trick play.
  useEffect(() => {
    const currentPhase = view?.phase;
    const currentTurn = view?.turn ?? null;
    const mySeat = view?.seat;
    const prev = prevTurnRef.current;
    prevTurnRef.current = { phase: currentPhase, turn: currentTurn };
    if (prev.phase === undefined || mySeat === undefined) return;
    const activePhase = currentPhase === "PLAYING" || currentPhase === "DEALER_BURY";
    if (activePhase && currentTurn === mySeat && prev.turn !== mySeat) {
      sfx.yourTurn();
    }
  }, [view?.phase, view?.turn, view?.seat]);

  const ctx = useMemo(() => (view ? { levelRank: view.levelRank, trumpSuit: view.trumpSuit } : null), [view]);
  const sortedHand = useMemo(() => (view && ctx ? sortCardsForDisplay(view.hand, ctx) : []), [view, ctx]);
  const currentLead = useMemo(() => {
    if (!view || !ctx || view.phase !== "PLAYING") return null;
    const leadPlay = view.currentTrick?.plays[0];
    if (!leadPlay) return null;
    const res = analyzeLead(leadPlay.cards, ctx, view.rules);
    return res.ok ? res.lead : null;
  }, [view, ctx]);
  const unplayableIds = useMemo(() => {
    if (!view || !ctx || view.phase !== "PLAYING" || view.turn !== view.seat || !currentLead) return undefined;
    const set = getUnplayableIdsForFollow(view.hand, currentLead, ctx, view.rules);
    return set.size > 0 ? set : undefined;
  }, [view, ctx, currentLead]);

  if (!snapshot || !view || !meta || !ctx) {
    return <div className="flex h-full items-center justify-center text-white">{zhOnly ? "连接中…" : "Connecting…"}</div>;
  }

  const send = async (intent: TableIntent): Promise<boolean> => {
    const result = await client.send(intent);
    if (!result.ok) {
      sfx.reject();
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
  const tablePoints = view.phase === "PLAYING" ? totalPoints((view.currentTrick?.plays ?? []).flatMap((p) => p.cards)) : 0;
  const declaring = DECLARING_PHASES.has(view.phase);
  const declareOption = declaring ? matchDeclaration(selectedCards, getDeclarationOptions(view.hand, view.declaration, view.declareRank, view.rules)) : null;
  const declareSelection = async () => {
    if (!declareOption) return;
    if (await send({ type: "DECLARE_TRUMP", cardIds: selectedCards.map((c) => c.id) })) setSelected(new Set());
  };

  // Play (or bury) the selection; a rejected play shakes the offending cards and keeps them selected.
  const canPlay = view.phase === "PLAYING" && view.turn === view.seat;
  const canBury = view.phase === "DEALER_BURY" && view.dealer === view.seat;
  const submitSelection = async () => {
    if ((!canPlay && !canBury) || selectedCards.length === 0) return;
    if (canBury && selectedCards.length !== view.rules.kittySize) {
      sfx.reject();
      setError(
        zhOnly
          ? `请选择正好 ${view.rules.kittySize} 张牌扣底（已选 ${selectedCards.length} 张）。`
          : `Select exactly ${view.rules.kittySize} cards to bury (${selectedCards.length} selected).`,
      );
      return;
    }
    const cardIds = selectedCards.map((c) => c.id);
    if (await send({ type: canPlay ? "PLAY_CARDS" : "BURY_CARDS", cardIds })) setSelected(new Set());
    else setRejected({ ids: new Set(cardIds), nonce: ++rejectNonce.current });
  };
  submitRef.current = canPlay || canBury ? () => void submitSelection() : declareOption ? () => void declareSelection() : null;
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
        reaction={reactions[seat] ?? null}
        orientation={position === "top" ? "horizontal" : "vertical"}
      />
    );
  };

  const allowHistory = meta?.allowHistory ?? true;
  useEffect(() => {
    if (!allowHistory && showHistory) setShowHistory(false);
  }, [allowHistory, showHistory]);

  // Desktop coach: top of the left column (a fixed-size face, so the table never shifts); its bubble opens rightward.
  const coach = tutorial && isDesktop && (
    <div className="relative z-40">
      <TutorialCoach view={view} meta={meta} onSuggest={(cardIds) => setSelected(new Set(cardIds))} bubbleSide="right" />
    </div>
  );

  return (
    // Full-bleed felt tabletop fixed to the viewport: one contiguous felt surface with zero board scrollbars.
    <div className="relative flex h-dvh flex-col overflow-hidden">
      <StatusBar
        view={view}
        meta={meta}
        onOpenLastTrick={() => setShowLastTrick(true)}
        onOpenBuriedKitty={() => setShowBuriedKitty(true)}
        onOpenHistory={() => setShowHistory((v) => !v)}
        historyOpen={showHistory}
        historyCount={log.length}
        onToggleHistoryEnabled={onToggleHistoryEnabled}
        historyPanel={
          allowHistory && showHistory && isDesktop && <CollapsibleMoveHistory entries={log} zhOnly={zhOnly} onClose={() => setShowHistory(false)} />
        }
      />
      {(headerExtra || (tutorial && !isDesktop)) && (
        // Phones: the coach's face sits at the left of this row; its bubble drops over the table.
        <div className="pointer-events-none relative z-30 flex shrink-0 items-center justify-center gap-2 px-3 pt-1 sm:px-5">
          {tutorial && !isDesktop && (
            <div className="mr-auto shrink-0">
              <TutorialCoach view={view} meta={meta} onSuggest={(cardIds) => setSelected(new Set(cardIds))} bubbleSide="below" />
            </div>
          )}
          {headerExtra && (
            <div className="pointer-events-auto min-w-0 max-w-full overflow-hidden rounded-2xl border border-white/15 bg-black/35 shadow-md backdrop-blur-md">
              {headerExtra}
            </div>
          )}
        </div>
      )}
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Phones: the three other seats share the top row and the fixed oval trick arena sits below. */}
        <div className="grid min-h-0 flex-1 grid-cols-3 grid-rows-[auto_minmax(0,1fr)] items-center gap-1.5 px-2 py-1 sm:grid-cols-[9.5rem_1fr_9.5rem] sm:gap-4 sm:px-4 sm:py-2">
          <div className="relative z-10 col-start-2 row-start-1 flex min-w-0 justify-center">{renderSeat("top")}</div>
          <div className="col-start-1 row-start-1 flex min-w-0 items-center sm:row-span-2 sm:h-full sm:min-h-0 sm:flex-col sm:items-start sm:self-stretch">
            {coach}
            <div className="sm:my-auto">{renderSeat("left")}</div>
          </div>
          <div className="relative col-span-3 col-start-1 row-start-2 flex h-full min-h-0 min-w-0 flex-col items-center justify-center self-stretch [container-type:size] sm:col-span-1 sm:col-start-2">
            {/* Floats over the felt so declaring never resizes the table. */}
            <div className="absolute inset-x-0 top-0 z-30 mx-auto flex w-full max-w-xl flex-col gap-2 sm:left-auto sm:right-0 sm:mx-0 sm:max-w-md empty:hidden [&>section]:bg-black/65 [&>section]:shadow-xl [&>section]:backdrop-blur-md">
              <DeclarationPanel
                view={view}
                meta={meta}
                onPass={() => void send({ type: "PASS_DECLARATION" })}
              />
              <KittyRevealPanel view={view} />
            </div>
            <TrickArea view={view} meta={meta} tutorial={tutorial} />
          </div>
          <div className="col-start-3 row-start-1 flex min-w-0 items-center justify-end sm:row-start-2">{renderSeat("right")}</div>
        </div>

        {/* Lower felt dock: boxy YourSeatPlaque + emoji menu on the bottom-left + zero-box floating ActionBar centered above the hand */}
        <div className="relative z-10 flex flex-wrap items-end justify-center gap-1.5 px-2 pb-1 sm:static sm:px-5">
          {/* Your seat + emoji: bottom-left corner beside the hand on desktop, in the dock row on phones. */}
          <div className="mr-auto flex items-end gap-1.5 sm:absolute sm:bottom-3 sm:left-4 sm:z-20 sm:flex-col sm:items-start">
            <YourSeatPlaque view={view} meta={meta} reaction={reactions[view.seat] ?? null} />
            <ReactionMenu onReact={(emoji) => void client.sendReaction?.(emoji)} />
          </div>
          {/* Phones: points on the current trick sit in the dock's empty right side so they never cover cards (desktop: felt centre). */}
          {tablePoints > 0 && (
            <div
              key={tablePoints}
              className="score-bump ml-auto self-center rounded-xl border border-amber-300/50 bg-black/55 px-3 py-1.5 text-center leading-tight shadow-lg backdrop-blur-md sm:hidden"
              data-testid="table-points"
            >
              <div className="text-[10px] font-semibold text-amber-100/75">{zhOnly ? <Zh>桌上分</Zh> : "On the table"}</div>
              <div className="text-base font-black text-amber-300">+{tablePoints}</div>
            </div>
          )}
          <div className="mx-auto w-full sm:w-auto">
            <ActionBar
              view={view}
              meta={meta}
              selected={selectedCards}
              selectedIds={selected}
              kittyIds={kittyIds}
              zhOnly={zhOnly}
              error={error}
              banner={banner}
              onClear={() => setSelected(new Set())}
              onSelectIds={(ids) => setSelected(new Set(ids))}
              onPlay={() => void submitSelection()}
              onBury={() => void submitSelection()}
              declareOption={declareOption}
              onDeclare={() => void declareSelection()}
              onRevolt={() => void send({ type: "REVOLT" })}
            />
          </div>
        </div>

        <Hand
          cards={sortedHand}
          selected={selected}
          onToggle={toggle}
          onSetSelected={setSelected}
          isTrump={(c: Card) => getEffectiveSuit(c, ctx) === "trump"}
          getEffectiveSuit={(c: Card) => getEffectiveSuit(c, ctx)}
          getGroupIds={(c: Card) => findMatchingGroupIds(c, sortedHand, ctx, view.rules)}
          isLevel={(c: Card) => isLevelCard(c, view.levelRank)}
          isKitty={(c: Card) => view.phase === "DEALER_BURY" && kittyIds.has(c.id)}
          revealedIds={myDeclarationIds}
          dimmedIds={unplayableIds}
          rejected={rejected}
          disabled={view.phase === "ROUND_SCORING" || view.phase === "MATCH_COMPLETE"}
          onQuickPlay={canPlay || canBury ? () => void submitSelection() : undefined}
        />
      </main>
      {devPanel && (
        <div className="pointer-events-none fixed bottom-3 right-3 z-30 flex flex-col items-end gap-2">
          {showDevTools && (
            <div className="pointer-events-auto max-h-[70dvh] w-72 overflow-y-auto rounded-2xl border border-fuchsia-300/30 bg-slate-950/90 p-2 shadow-2xl backdrop-blur-md">
              {devPanel}
            </div>
          )}
          <button
            type="button"
            className="pointer-events-auto rounded-full border border-fuchsia-300/40 bg-fuchsia-950/80 px-3 py-1 text-xs font-bold text-fuchsia-100 shadow-lg backdrop-blur-md hover:bg-fuchsia-900/90"
            onClick={() => setShowDevTools((v) => !v)}
            aria-expanded={showDevTools}
            data-testid="dev-tools-toggle"
          >
            {showDevTools ? "Close Dev Tools" : "Dev Tools"}
          </button>
        </div>
      )}
      {showLastTrick && <LastTrickModal view={view} meta={meta} onClose={() => setShowLastTrick(false)} />}
      {showBuriedKitty && <BuriedKittyModal view={view} onClose={() => setShowBuriedKitty(false)} />}
      {allowHistory && showHistory && !isDesktop && <HistoryDrawer entries={log} onClose={() => setShowHistory(false)} />}
      {(view.phase === "ROUND_SCORING" || view.phase === "MATCH_COMPLETE") && !delayingSummary && (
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

function CollapsibleMoveHistory({ entries, zhOnly, onClose }: { entries: LogEntry[]; zhOnly: boolean; onClose: () => void }) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [entries]);

  return (
    <section
      className="pointer-events-auto flex w-full flex-col rounded-2xl border border-white/15 bg-slate-950/80 p-3 text-xs text-white shadow-xl backdrop-blur-md"
      aria-label="Move history"
      data-testid="collapsible-history"
    >
      <div className="mb-1.5 flex items-center justify-between border-b border-white/10 pb-1">
        <span className="font-bold uppercase tracking-wide text-emerald-100/85">
          {zhOnly ? <Zh>牌局记录</Zh> : "Move history"}
        </span>
        <button type="button" className="btn-xs px-2 py-0.5 text-[11px]" onClick={onClose}>
          {zhOnly ? "收起" : "Hide"}
        </button>
      </div>
      <div className="max-h-48 space-y-1 overflow-y-auto pr-1" aria-live="polite">
        {entries.length === 0 ? (
          <p className="text-white/60">{zhOnly ? "暂无记录。" : "No moves yet."}</p>
        ) : (
          entries.map((e) => (
            <div key={e.id} className={TONE_CLASS[e.tone]}>
              {zhOnly ? e.zhText : e.text}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>
    </section>
  );
}

interface ActionBarProps {
  view: PlayerGameView;
  meta: TableMeta;
  selected: Card[];
  selectedIds: ReadonlySet<string>;
  kittyIds: ReadonlySet<string>;
  zhOnly: boolean;
  error: string | null;
  banner: { text: string; zhText: string; tone: Tone } | null;
  onClear: () => void;
  onSelectIds: (ids: Iterable<string>) => void;
  onPlay: () => void;
  onBury: () => void;
  declareOption: DeclarationOption | null;
  onDeclare: () => void;
  onRevolt: () => void;
}

function ActionBar({
  view,
  meta,
  selected,
  selectedIds,
  kittyIds,
  zhOnly,
  error,
  banner,
  onClear,
  onSelectIds,
  onPlay,
  onBury,
  declareOption,
  onDeclare,
  onRevolt,
}: ActionBarProps) {
  const ctx = { levelRank: view.levelRank, trumpSuit: view.trumpSuit };
  const myTurn = view.turn === view.seat;
  const nameOf = (seat: Seat | null) =>
    seat === null ? "" : seat === view.seat ? (zhOnly ? "你" : "you") : playerDisplayName(meta, seat, zhOnly);
  let prompt: ReactNode = null;
  let actions: ReactNode = null;
  let hint: string | null = null;
  let selectionBadge: ReactNode = null;

  if (view.phase === "DEALER_BURY") {
    const size = view.rules.kittySize;
    if (view.seat === view.dealer) {
      const buriedPts = totalPoints(selected);
      prompt = zhOnly ? (
        <span>
          请选择 {size} 张牌<Zh>扣底</Zh> ·{" "}
          <strong data-testid="bury-count">
            {selected.length} / {size} <Zh>已选</Zh>
          </strong>
          <span className="ml-2 text-amber-200/90">· 底牌分：{buriedPts}</span>
          {kittyIds.size > 0 && <span className="ml-2 text-sky-200/90">· {kittyIds.size} 张新底牌</span>}
        </span>
      ) : (
        <span>
          Select exactly {size} cards to bury · <strong data-testid="bury-count">{selected.length} / {size} selected</strong>
          <span className="ml-2 text-amber-200/90">· Buried points: {buriedPts}</span>
          {kittyIds.size > 0 && <span className="ml-2 text-sky-200/90">· {kittyIds.size} new from kitty</span>}
        </span>
      );
      const readyToBury = selected.length > 0 && selected.length === size;
      actions = (
        <>
          {kittyIds.size === size && (
            <button
              type="button"
              className="btn btn-ghost !rounded-full border border-white/20 bg-black/35 px-3.5 py-2 text-xs shadow-md backdrop-blur-md hover:bg-black/50 sm:py-1.5 sm:text-sm"
              onClick={() => onSelectIds(kittyIds)}
              data-testid="select-kitty-button"
            >
              {zhOnly ? <Zh>底牌</Zh> : "Select kitty"}
            </button>
          )}
          <button
            type="button"
            className="btn btn-light !rounded-full px-4 py-2 text-xs shadow-lg sm:py-1.5 sm:text-sm"
            disabled={selected.length === 0}
            onClick={onClear}
          >
            {zhOnly ? <Zh>清空</Zh> : "Clear"}
          </button>
          <button
            type="button"
            className={`btn btn-gold !rounded-full px-5 py-2 text-xs shadow-lg sm:py-1.5 sm:text-sm ${readyToBury ? "ring-2 ring-amber-200/90 turn-pulse" : ""}`}
            disabled={selected.length !== size}
            onClick={onBury}
            data-testid="bury-button"
          >
            {zhOnly ? (
              <>
                <Zh>扣底</Zh> {size}
              </>
            ) : (
              `Bury ${size}`
            )}
          </button>
        </>
      );
    }
  } else if (view.phase === "PLAYING") {
    const leadPlay = view.currentTrick?.plays[0];
    if (myTurn) {
      let quickSelectSuitBtn: ReactNode = null;
      let readyToPlay = false;
      if (!leadPlay) {
        if (selected.length > 0) {
          const leadDesc = describeSelectionLead(selected, ctx, view.rules);
          readyToPlay = leadDesc.ok;
          selectionBadge = leadDesc.ok ? (
            <span
              className="inline-flex w-fit items-center rounded-full border border-emerald-300/30 bg-emerald-400/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-200"
              data-testid="lead-preview"
            >
              {zhOnly ? leadDesc.zhLabel : leadDesc.label}
            </span>
          ) : (
            <span
              className="inline-flex w-fit items-center rounded-full border border-amber-300/30 bg-amber-400/20 px-2.5 py-0.5 text-xs font-semibold text-amber-200"
              data-testid="lead-preview"
            >
              {zhOnly ? leadDesc.zhMessage : leadDesc.message}
            </span>
          );
        }
      } else {
        const analysis = analyzeLead(leadPlay.cards, ctx, view.rules);
        if (analysis.ok) {
          const n = analysis.lead.cards.length;
          const suitEn = analysis.lead.suit === "trump" ? "trump" : SUIT_NAME[analysis.lead.suit];
          const suitZh = analysis.lead.suit === "trump" ? "主" : SUIT_NAME_ZH[analysis.lead.suit];
          const inSuitIds = getInSuitFollowIds(view.hand, analysis.lead.suit, ctx);
          if (inSuitIds.length > 0 && inSuitIds.length <= n) {
            const alreadySelectedAll = selected.length === inSuitIds.length && inSuitIds.every((id) => selectedIds.has(id));
            quickSelectSuitBtn = (
              <button
                type="button"
                className="btn btn-ghost !rounded-full border border-white/20 bg-black/35 px-3.5 py-2 text-xs shadow-md backdrop-blur-md hover:bg-black/50 sm:py-1.5 sm:text-sm"
                disabled={alreadySelectedAll}
                onClick={() => onSelectIds(inSuitIds)}
                data-testid="select-suit-button"
              >
                {zhOnly ? `选${suitZh} (${inSuitIds.length})` : `Select ${suitEn} (${inSuitIds.length})`}
              </button>
            );
          }
          if (selected.length === n) {
            const issue = validateFollow(view.hand, selected, analysis.lead, ctx, view.rules);
            if (issue) hint = issue.message;
            else readyToPlay = selected.length > 0;
          }
        } else {
          readyToPlay = selected.length > 0;
        }
      }
      actions = (
        <>
          {quickSelectSuitBtn}
          <button
            type="button"
            className="btn btn-light !rounded-full px-4 py-2 text-xs shadow-lg sm:py-1.5 sm:text-sm"
            disabled={selected.length === 0}
            onClick={onClear}
          >
            {zhOnly ? <Zh>清空</Zh> : "Clear"}
          </button>
          <button
            type="button"
            className={`btn btn-gold !rounded-full min-w-28 px-5 py-2 text-xs shadow-lg sm:py-1.5 sm:text-sm ${readyToPlay ? "ring-2 ring-amber-200/90 turn-pulse" : ""}`}
            disabled={selected.length === 0}
            onClick={onPlay}
            data-testid="play-button"
          >
            {zhOnly ? (
              <>
                <Zh>出牌</Zh>
                {selected.length > 0 ? ` (${selected.length})` : ""}
              </>
            ) : (
              `Play${selected.length > 0 ? ` (${selected.length})` : ""}`
            )}
          </button>
        </>
      );
    }
  } else if (view.phase === "DEALING_AND_DECLARING") {
    prompt = zhOnly ? (
      <>
        <Zh>发牌中</Zh>… {view.dealtCount} / {view.totalToDeal}
        {isDealUpForGrabs(view) && (
          <>
            {" "}
            · 先亮 {stealTarget(view, true)} 者<Zh>抢庄</Zh>
          </>
        )}
      </>
    ) : (
      <>
        Dealing… {view.dealtCount} / {view.totalToDeal}
        {isDealUpForGrabs(view) && (
          <>
            {" "}
            · First to show a {stealTarget(view)} takes the kitty and the deal (<Zh>抢庄</Zh>)
          </>
        )}
      </>
    );
  } else if (view.phase === "KITTY_TRUMP_REVEAL") {
    prompt = zhOnly ? (
      <>
        正在<Zh>翻底牌</Zh> — 手中有<Zh>级牌</Zh>仍可<Zh>亮主</Zh>。
      </>
    ) : (
      "Revealing the kitty — declare now if you want to set trump first."
    );
  } else if (view.phase === "TRUMP_FINALIZATION") {
    if (view.trump === null) {
      prompt = zhOnly ? (
        `无人亮 ${stealTarget(view, true)} — 最后亮主机会，否则将重新发牌。`
      ) : (
        `Nobody has shown a ${stealTarget(view)} — last call to declare, otherwise the cards are redealt.`
      );
    } else if (view.dealerByDeclaration) {
      prompt = zhOnly ? (
        <>
          已<Zh>单张亮主</Zh> — <Zh>对子</Zh>仍可<Zh>反主</Zh>并<Zh>抢庄</Zh>。
        </>
      ) : (
        <>
          A single was shown — a pair may still override it (<Zh>反主</Zh>) and take the deal.
        </>
      );
    } else {
      prompt = zhOnly ? (
        <>
          已<Zh>单张亮主</Zh> — <Zh>对子</Zh>仍可<Zh>反主</Zh>。
        </>
      ) : (
        <>
          A single was declared — a pair may still override it (<Zh>反主</Zh>).
        </>
      );
    }
  }

  if (DECLARING_PHASES.has(view.phase)) {
    const options = getDeclarationOptions(view.hand, view.declaration, view.declareRank, view.rules);
    if (options.length > 0) {
      const sym = declareOption ? SUIT_SYMBOL[declareOption.suit] : "";
      const overriding = view.declaration !== null;
      if (selected.length > 0 && !declareOption) {
        hint = zhOnly
          ? `选一张 ${view.declareRank}（或一对相同的 ${view.declareRank}）来亮主`
          : `Select one ${view.declareRank}${view.rules.deckCount === 2 ? ` (or an identical pair of ${view.declareRank}s)` : ""} to declare`;
      }
      actions = (
        <>
          {selected.length > 0 && (
            <button type="button" className="btn btn-light !rounded-full px-4 py-2 text-xs shadow-lg sm:py-1.5 sm:text-sm" onClick={onClear}>
              {zhOnly ? <Zh>清空</Zh> : "Clear"}
            </button>
          )}
          <button
            type="button"
            className={`btn btn-gold !rounded-full min-w-28 px-5 py-2 text-xs shadow-lg sm:py-1.5 sm:text-sm ${declareOption ? "ring-2 ring-amber-200/90 turn-pulse" : ""}`}
            disabled={!declareOption}
            onClick={onDeclare}
            title={zhOnly ? "向所有人亮出牌（仍保留在手中）" : "Reveal the selected card(s) to everyone — they stay in your hand"}
            data-testid={declareOption ? `declare-${declareOption.kind}-${declareOption.suit}` : "declare-button"}
          >
            {zhOnly ? (
              <>
                <Zh>{overriding ? "反主" : "亮主"}</Zh>
                {declareOption ? ` ${sym}` : ""}
              </>
            ) : declareOption ? (
              <>
                {overriding ? "Override" : "Declare"} {sym}
                {declareOption.kind === "pair" ? " pair" : ""}
              </>
            ) : (
              `Declare (select a ${view.declareRank})`
            )}
          </button>
        </>
      );
    }
  }

  if (view.canRevolt) {
    actions = (
      <>
        {actions}
        <button
          type="button"
          className="btn !rounded-full bg-rose-700 px-4 py-2 text-xs text-white shadow-lg hover:bg-rose-600 sm:py-1.5 sm:text-sm"
          onClick={onRevolt}
          title={
            zhOnly
              ? `手中分数不超过 ${view.rules.revoltMaxHandPoints} — 重新洗牌发牌并重新抢庄`
              : `Your hand has ${view.rules.revoltMaxHandPoints === 0 ? "no points" : `${view.rules.revoltMaxHandPoints} points or fewer`} — reshuffle, redeal, and reopen the deal`
          }
          data-testid="revolt-button"
        >
          {zhOnly ? (
            <Zh>造反</Zh>
          ) : (
            <>
              Revolt (<Zh>造反</Zh>)
            </>
          )}
        </button>
      </>
    );
  }

  const hasStatusPills = Boolean(prompt || selectionBadge || banner || (hint && !error) || error);

  return (
    <div className="flex flex-col items-center text-center text-white sm:relative" data-testid="action-bar">
      {hasStatusPills && (
        <div className="pointer-events-auto absolute bottom-full left-1/2 z-20 mb-1.5 flex w-[min(92vw,44rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 text-xs sm:text-sm">
          {prompt && (
            <span
              className="rounded-full border border-white/10 bg-black/45 px-3.5 py-1 text-white/95 shadow-md backdrop-blur-md"
              data-testid="prompt"
            >
              {prompt}
            </span>
          )}
          {selectionBadge}
          {banner && (
            <span
              className={`rounded-full border border-white/15 bg-black/55 px-3.5 py-1 font-semibold shadow-md backdrop-blur-md ${TONE_CLASS[banner.tone]}`}
              role="status"
              data-testid="banner"
            >
              {zhOnly ? banner.zhText : banner.text}
            </span>
          )}
          {hint && !error && (
            <span className="rounded-full border border-amber-300/30 bg-black/55 px-3.5 py-1 text-xs font-medium text-amber-200 shadow-md backdrop-blur-md">
              {zhOnly ? "提示" : "Hint"}: {hint}
            </span>
          )}
          {error && (
            <span
              className="rounded-full border border-rose-400/40 bg-rose-950/80 px-3.5 py-1 font-semibold text-rose-200 shadow-md backdrop-blur-md"
              role="alert"
              data-testid="error"
            >
              {error}
            </span>
          )}
        </div>
      )}
      <div className="flex min-h-9 flex-wrap items-center justify-center gap-2">{actions}</div>
    </div>
  );
}
