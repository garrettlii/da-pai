import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SEATS, type Card, type Seat } from "@shengji/game-engine";
import { legalCards, scorePile, scoringPiles } from "@shengji/game-engine/gongzhu";
import type { GongzhuUpdate } from "@shengji/shared";
import type { GameClient } from "../../client/types";
import { lastTrickDelta, signed, sortGongzhuHand } from "../../ui/gongzhu";
import { cardText, playerDisplayName, relativePosition, seatName, type RelativePosition } from "../../ui/labels";
import { useChineseOnly } from "../../ui/locale";
import { sfx } from "../../ui/sfx";
import { useMediaQuery } from "../../ui/useMediaQuery";
import { useReactions } from "../../ui/useReactions";
import { enterSubmitsSelection } from "../GameScreen";
import { Hand } from "../Hand";
import { ReactionMenu } from "../ReactionMenu";
import { SeatPanel } from "../SeatPanel";
import { HistoryIcon, Item, LanguageAndSound } from "../StatusBar";
import { PlaqueShell } from "../TableAnchors";
import { Bi, Zh } from "../Zh";
import { InfoModal, ScoreSheet } from "./GongzhuModals";
import { GongzhuSummary } from "./GongzhuSummary";
import { GongzhuTrick } from "./GongzhuTrick";
import { TakenCards } from "./TakenCards";

export interface GongzhuScreenProps {
  client: GameClient;
  update: GongzhuUpdate;
  connected: boolean;
  /** Room code, connection state and leaving: the same strip as the Sheng Ji table. */
  headerExtra: ReactNode;
  /** Host only: close the game and bring everyone back to the lobby. */
  onEndGame?: () => void;
}

/** Same pace as Sheng Ji's deal. */
const DEAL_STEP_MS = 120;
const NO_CARDS: ReadonlySet<string> = new Set();

/** Shows a fresh hand arriving card by card; the server deals it all at once. */
function useDeal(round: number, handSize: number): number {
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [deal, setDeal] = useState({ round: 0, shown: 0 });
  const instant = reducedMotion || handSize < 13;
  if (deal.round !== round) setDeal({ round, shown: instant ? 13 : 0 });
  useEffect(() => {
    if (deal.shown >= 13) return;
    const timer = setTimeout(() => {
      sfx.deal();
      setDeal((d) => ({ ...d, shown: d.shown + 1 }));
    }, DEAL_STEP_MS);
    return () => clearTimeout(timer);
  }, [deal]);
  return deal.round === round ? deal.shown : 0;
}

export function GongzhuScreen({ client, update, connected, headerExtra, onEndGame }: GongzhuScreenProps) {
  const { view, meta } = update;
  const me = view.seat;
  const zhOnly = useChineseOnly();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const reactions = useReactions(client);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejected, setRejected] = useState<{ ids: ReadonlySet<string>; nonce: number } | null>(null);
  const [modal, setModal] = useState<"scores" | "info" | null>(null);
  const [showSummary, setShowSummary] = useState(false);

  const shown = useDeal(view.roundNumber, view.hand.length);
  const dealing = shown < 13;
  const hand = useMemo(() => sortGongzhuHand(dealing ? view.hand.slice(0, shown) : view.hand), [view.hand, dealing, shown]);
  const selected = view.hand.find((c) => c.id === selectedId) ?? null;
  const myTurn = view.turn === me && !dealing;
  const ledSuit = view.currentTrick[0]?.card.suit ?? null;
  const unplayable = useMemo(() => {
    if (!myTurn) return undefined;
    const legal = new Set(legalCards(view.hand, ledSuit).map((c) => c.id));
    return new Set(view.hand.filter((c) => !legal.has(c.id)).map((c) => c.id));
  }, [myTurn, view.hand, ledSuit]);

  const piles = useMemo(() => scoringPiles(view.completedTricks), [view.completedTricks]);
  const roundOver = view.phase === "ROUND_OVER";
  const totalBefore = (seat: Seat) => view.totals[seat] - (roundOver ? view.history.at(-1)![seat] : 0);

  // The last trick resolves on the table before the summary covers it.
  useEffect(() => {
    if (!roundOver) return setShowSummary(false);
    const timer = setTimeout(() => setShowSummary(true), reducedMotion ? 0 : 1200);
    return () => clearTimeout(timer);
  }, [roundOver, reducedMotion]);

  useEffect(() => {
    setSelectedId(null);
    setError(null);
  }, [view.roundNumber]);

  useEffect(() => {
    if (myTurn) sfx.yourTurn();
  }, [myTurn, view.completedTricks.length]);

  // Card and trick sounds, timed like Sheng Ji's: the chime lands with the sweep.
  const heard = useRef({ revision: view.revision, tricks: view.completedTricks.length });
  useEffect(() => {
    const before = heard.current;
    heard.current = { revision: view.revision, tricks: view.completedTricks.length };
    if (view.revision === before.revision || (view.currentTrick.length === 0 && view.completedTricks.length === 0)) return;
    sfx.play("single");
    if (view.completedTricks.length <= before.tricks) return;
    const delta = lastTrickDelta(view.completedTricks);
    const good = view.completedTricks.at(-1)!.winner === me && delta <= 0;
    window.setTimeout(() => {
      sfx.trickWon(good);
      if (good) sfx.points(-delta);
    }, 520);
  }, [view, me]);

  useEffect(() => {
    if (!rejected) return;
    const timer = setTimeout(() => setRejected(null), 1000);
    return () => clearTimeout(timer);
  }, [rejected]);

  const play = async () => {
    if (!myTurn || !selected) return;
    const result = await client.send({ type: "PLAY_CARDS", cardIds: [selected.id] });
    if (result.ok) {
      setSelectedId(null);
      setError(null);
      return;
    }
    sfx.reject();
    setError(result.error.message);
    setRejected((prev) => ({ ids: new Set([selected.id]), nonce: (prev?.nonce ?? 0) + 1 }));
  };

  const playRef = useRef(play);
  playRef.current = play;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!enterSubmitsSelection(event)) return;
      event.preventDefault();
      void playRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const scoreBadge = (seat: Seat, compact = false) => {
    const round = scorePile(piles[seat]!).total;
    return (
      <span className={`whitespace-nowrap rounded bg-black/35 px-1.5 py-0.5 font-semibold tabular-nums text-white/75 ${compact ? "text-[11px]" : ""} ${compact && piles[seat]!.length === 0 ? "max-sm:hidden" : ""}`} data-testid={`score-${seat}`}>
        {/* On phones my own total is already in the header. */}
        <span className={compact ? "max-sm:hidden" : ""}>
          {zhOnly ? "总分" : "Total"} <span className="text-white">{signed(totalBefore(seat))}</span>
        </span>
        {piles[seat]!.length > 0 && <span className={`text-amber-200 ${compact ? "sm:ml-1.5" : "ml-1.5"}`}>{signed(round)}</span>}
      </span>
    );
  };

  const renderSeat = (position: Exclude<RelativePosition, "bottom">) => {
    const seat = SEATS.find((s) => relativePosition(me, s) === position)!;
    return (
      <div className="relative w-full min-w-0 sm:w-auto">
        <SeatPanel
          seat={seat}
          info={meta.seats[seat]}
          cardCount={view.handCounts[seat]!}
          relation="opponent"
          isTurn={view.turn === seat}
          isDealer={false}
          defending={false}
          rolesOpen
          reaction={reactions[seat] ?? null}
          orientation={position === "top" ? "horizontal" : "vertical"}
          badges={scoreBadge(seat)}
        />
        {/* Taken cards lie on the table in front of their player, so the plaque and felt never change size. */}
        <TakenCards
          cards={piles[seat]!}
          testId={`taken-${seat}`}
          className={`absolute left-0 top-full z-10 -mt-1 px-1 sm:mt-2 sm:w-36 sm:px-0 ${position === "top" ? "sm:left-full sm:top-1/2 sm:ml-3 sm:mt-0 sm:-translate-y-1/2" : position === "right" ? "sm:left-auto sm:right-0" : ""}`}
        />
      </div>
    );
  };

  const opening = view.completedTricks.length === 0 && view.currentTrick.length === 0;
  const leader = view.firstLeader === me ? (zhOnly ? "你" : "You") : playerDisplayName(meta, view.firstLeader, zhOnly);
  const lead = view.firstLeader === me ? "lead" : "leads";
  const prompt = !opening
    ? null
    : zhOnly
      ? `${leader}先出（${view.roundNumber === 1 ? "持♠2" : "上局吃猪"}）`
      : `${leader} ${lead}: ${view.roundNumber === 1 ? "holds the 2♠" : "took the Q♠ last round"}`;

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden" data-testid="gongzhu-screen">
      <header className="pointer-events-none relative z-20 flex shrink-0 flex-nowrap items-start justify-between gap-1.5 px-2 pt-2 text-xs sm:gap-3 sm:px-5 sm:pt-4 sm:text-sm">
        <div className="pointer-events-auto flex min-w-0 max-w-full flex-wrap items-center gap-x-2.5 gap-y-1 rounded-2xl border border-white/15 bg-black/55 px-2.5 py-1.5 shadow-xl sm:gap-x-3.5 sm:gap-y-1.5 sm:bg-black/45 sm:px-3.5 sm:py-2 sm:backdrop-blur-md">
          <Item label={zhOnly ? "游戏" : "Game"}>
            <Zh placement="bottom">拱猪</Zh>
          </Item>
          <Item label={zhOnly ? "局" : "Round"}>
            {zhOnly ? `第${view.roundNumber}局` : <><span className="sm:hidden">Round </span>{view.roundNumber}</>}
          </Item>
          <div className="flex items-center gap-1 pl-0.5 sm:gap-1.5">
            <button
              type="button"
              onClick={() => setModal("info")}
              aria-label={zhOnly ? "详情" : "More info"}
              className="btn-xs inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/30 bg-white/10 p-0 font-serif text-sm font-bold italic text-white"
              data-testid="info-button"
            >
              i
            </button>
            <LanguageAndSound />
          </div>
        </div>
        <div className="pointer-events-auto ml-auto flex shrink-0 items-center gap-1.5 rounded-2xl border border-white/15 bg-black/45 px-1.5 py-1.5 shadow-xl backdrop-blur-md sm:gap-2.5 sm:px-3.5 sm:py-2">
          <div className="flex min-w-[4.5rem] items-baseline justify-between gap-2 rounded-xl bg-amber-300 px-2 py-1.5 leading-tight text-amber-950 shadow sm:min-w-[7rem] sm:px-3" data-testid="my-total">
            <span className="text-[10px] font-bold uppercase tracking-wide">{zhOnly ? "总分" : "Total"}</span>
            <span className="text-sm font-black leading-none tabular-nums sm:text-base">{signed(totalBefore(me))}</span>
          </div>
          <button type="button" className="btn-xs inline-flex items-center rounded-full border border-white/15 px-2.5 py-1.5 text-xs sm:py-1" onClick={() => setModal("scores")} aria-label={zhOnly ? "记分" : "Scores"} data-testid="scores-button">
            <HistoryIcon />
            <span className="hidden sm:inline">
              <Bi zh="记分" en="Scores" zhOnly={zhOnly} placement="bottom" />
            </span>
          </button>
        </div>
      </header>
      {/* Phones keep the room strip in the info panel to leave space for the table. */}
      <div className={`pointer-events-none relative z-30 shrink-0 items-center justify-center px-3 pt-1 sm:flex sm:px-5 ${connected ? "hidden" : "flex"}`}>
        <div className="pointer-events-auto min-w-0 max-w-full overflow-hidden rounded-2xl border border-white/15 bg-black/35 shadow-md backdrop-blur-md">{headerExtra}</div>
      </div>

      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="grid min-h-0 flex-1 grid-cols-3 grid-rows-[auto_minmax(0,1fr)] items-center gap-1.5 px-2 py-1 sm:grid-cols-[9.5rem_1fr_9.5rem] sm:gap-4 sm:px-4 sm:py-2">
          <div className="relative z-10 col-start-2 row-start-1 flex min-w-0 justify-center">{renderSeat("top")}</div>
          <div className="relative z-10 col-start-1 row-start-1 flex min-w-0 items-center sm:row-span-2 sm:h-full sm:self-stretch">{renderSeat("left")}</div>
          {/* The phone inset keeps the felt clear of the cards lying in front of the seats. */}
          <div className={`relative col-span-3 col-start-1 row-start-2 h-full min-h-0 min-w-0 self-stretch ${piles.some((p, seat) => seat !== me && p.length > 8) ? "pt-14" : "pt-8"} sm:col-span-1 sm:col-start-2 sm:pt-0`}>
            <div className="flex h-full flex-col items-center justify-center [container-type:size]">
              <GongzhuTrick view={view} meta={meta} />
            </div>
          </div>
          <div className="relative z-10 col-start-3 row-start-1 flex min-w-0 items-center justify-end sm:row-start-2">{renderSeat("right")}</div>
        </div>

        <div className="relative z-10 flex flex-wrap items-end justify-center gap-1.5 px-2 pb-1 sm:static sm:px-5">
          <div className="mr-auto flex min-w-0 flex-1 items-end gap-1.5 sm:absolute sm:bottom-3 sm:left-4 sm:z-20 sm:flex-col sm:items-start">
            <PlaqueShell
              avatar={meta.seats[me]?.avatar}
              name={playerDisplayName(meta, me, zhOnly)}
              detail={seatName(me, zhOnly)}
              isTurn={view.turn === me}
              className="max-sm:flex-row max-sm:items-center"
              ariaLabel={`${playerDisplayName(meta, me, zhOnly)}${view.turn === me ? ", your turn" : ""}`}
              reaction={reactions[me] ?? null}
            >
              <div className="flex">{scoreBadge(me, true)}</div>
            </PlaqueShell>
            <ReactionMenu onReact={(emoji) => void client.sendReaction?.(emoji)} />
            <TakenCards cards={piles[me]!} testId={`taken-${me}`} className="flex-1 pl-1 sm:order-first sm:w-36 sm:pl-0" />
          </div>
          <div className="mx-auto w-full sm:w-auto">
            <div className="flex flex-col items-center text-center text-white sm:relative" data-testid="action-bar">
              {(prompt || error) && (
                <div className="pointer-events-auto absolute bottom-full left-1/2 z-20 mb-1.5 flex w-[min(92vw,44rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 text-xs sm:text-sm">
                  {prompt && (
                    <span className="rounded-full border border-white/10 bg-black/45 px-3.5 py-1 text-white/95 shadow-md backdrop-blur-md" data-testid="prompt">
                      {prompt}
                    </span>
                  )}
                  {error && (
                    <span className="rounded-full border border-rose-400/40 bg-rose-950/80 px-3.5 py-1 font-semibold text-rose-200 shadow-md backdrop-blur-md" role="alert" data-testid="error">
                      {error}
                    </span>
                  )}
                </div>
              )}
              <div className="flex min-h-9 flex-wrap items-center justify-center gap-2">
                {myTurn && (
                  <button
                    type="button"
                    className={`btn btn-gold min-w-28 !rounded-full px-5 py-2 text-xs shadow-lg sm:py-1.5 sm:text-sm ${selected ? "turn-pulse ring-2 ring-amber-200/90" : ""}`}
                    disabled={!selected}
                    onClick={() => void play()}
                    data-testid="play-button"
                  >
                    {zhOnly ? <Zh>出牌</Zh> : "Play"}
                    {selected && ` ${cardText(selected, zhOnly)}`}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <Hand
          key={view.roundNumber}
          cards={hand}
          selected={selected ? new Set([selected.id]) : NO_CARDS}
          onToggle={(id) => {
            setSelectedId((prev) => (prev === id ? null : id));
            setError(null);
          }}
          // Only one card is ever played: a drag across the hand moves the selection along.
          onSetSelected={(next) => setSelectedId([...next].at(-1) ?? null)}
          isTrump={() => false}
          getEffectiveSuit={(c: Card) => (c.kind === "standard" ? c.suit : "")}
          revealedIds={NO_CARDS}
          dimmedIds={unplayable}
          rejected={rejected}
          disabled={roundOver}
          onQuickPlay={myTurn ? () => void play() : undefined}
          showPoints={false}
          fitPhone
        />
      </main>

      {modal === "scores" && <ScoreSheet view={view} meta={meta} onClose={() => setModal(null)} />}
      {modal === "info" && <InfoModal roomControls={headerExtra} onClose={() => setModal(null)} />}
      {showSummary && roundOver && <GongzhuSummary view={view} meta={meta} onContinue={() => void client.send({ type: "READY_FOR_NEXT_ROUND" })} onEndGame={onEndGame} />}
    </div>
  );
}
