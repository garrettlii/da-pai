import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SEATS, type Seat, type StandardCard } from "@shengji/game-engine";
import { isPig, legalCards, scoringPiles, type GongzhuPlay } from "@shengji/game-engine/gongzhu";
import type { GongzhuUpdate } from "@shengji/shared";
import type { GameClient } from "../../client/types";
import { buzz, COLLECT_MS, findPending, shortName, sortGongzhuHand, trickOutcome, useTrickStage, type PendingPlay } from "../../ui/gongzhu";
import { relativePosition, SUIT_NAME_ZH, type RelativePosition } from "../../ui/labels";
import { toggleChineseOnly, useChineseOnly } from "../../ui/locale";
import { sfx } from "../../ui/sfx";
import { useReactions } from "../../ui/useReactions";
import { ReactionMenu } from "../ReactionMenu";
import { ModalShell } from "../TableModals";
import { Bi, Zh } from "../Zh";
import { GongzhuHand } from "./GongzhuHand";
import { GongzhuSeat } from "./GongzhuSeat";
import { GongzhuSummary, ScoreSheet } from "./GongzhuSummary";
import { GongzhuTrick } from "./GongzhuTrick";

export interface GongzhuScreenProps {
  client: GameClient;
  update: GongzhuUpdate;
  roomCode: string;
  isHost: boolean;
  connected: boolean;
  onLeave: () => void;
  /** Host only: close the game and bring everyone back to the lobby. */
  onEndGame: () => void;
}

const DEAL_STEP_MS = 45;
const SUIT_ICON = { clubs: "♣", diamonds: "♦", hearts: "♥", spades: "♠" } as const;

export function GongzhuScreen({ client, update, roomCode, isHost, connected, onLeave, onEndGame }: GongzhuScreenProps) {
  const { view, meta } = update;
  const me = view.seat;
  const zhOnly = useChineseOnly();
  const reactions = useReactions(client);
  const arenaRef = useRef<HTMLDivElement>(null);
  const [raised, setRaised] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingPlay | null>(null);
  const [myOrigin, setMyOrigin] = useState<{ x: number; y: number } | null>(null);
  const [refused, setRefused] = useState<{ id: string; nonce: number; text: string } | null>(null);
  const [sheet, setSheet] = useState<"scores" | "menu" | null>(null);
  const [muted, setMuted] = useState(() => sfx.isMuted());

  const nameOf = (seat: Seat) => shortName(meta, seat, zhOnly);

  // My card leaves the hand at once; the server's answer confirms it or sends it back.
  const pendingCard = findPending(view, pending);
  const hand = useMemo(() => sortGongzhuHand(view.hand.filter((c) => c.id !== pendingCard?.id)), [view.hand, pendingCard]);

  const outcome = useMemo(() => trickOutcome(view.completedTricks), [view.completedTricks]);
  const stage = useTrickStage(view, outcome, pendingCard !== null);
  const lastTrick = view.completedTricks.at(-1);
  const plays: GongzhuPlay[] = stage !== "idle" && lastTrick ? lastTrick.plays : [...view.currentTrick, ...(pendingCard ? [{ seat: me, card: pendingCard }] : [])];

  // Piles count a trick only once its cards have arrived.
  const piles = useMemo(() => scoringPiles(stage === "idle" ? view.completedTricks : view.completedTricks.slice(0, -1)), [view.completedTricks, stage]);
  const roundOver = view.phase === "ROUND_OVER";
  const lastRound = roundOver ? view.history.at(-1)! : null;
  const totalsBefore = view.totals.map((t, s) => t - (lastRound?.[s] ?? 0));
  const best = Math.min(...totalsBefore);
  const showSummary = roundOver && stage === "idle";

  // A trick still on display hides newer plays, so wait for the table to catch up before acting on them.
  const myTurn = view.turn === me && pendingCard === null && (stage === "idle" || view.currentTrick.length === 0);
  const ledSuit = view.currentTrick[0]?.card.suit ?? null;
  const legal = useMemo(() => (myTurn ? new Set(legalCards(view.hand, ledSuit).map((c) => c.id)) : null), [myTurn, view.hand, ledSuit]);
  const raisedCard = hand.find((c) => c.id === raised) ?? null;

  // My turn: keep a card I lined up if it is still allowed; a forced card raises itself.
  useEffect(() => {
    if (!legal) return;
    setRaised((prev) => (legal.size === 1 ? [...legal][0]! : prev && legal.has(prev) ? prev : null));
    sfx.yourTurn();
  }, [legal]);

  useEffect(() => {
    if (!refused) return;
    const timer = setTimeout(() => setRefused(null), 1600);
    return () => clearTimeout(timer);
  }, [refused]);

  // The deal: a riffle under the cards flying in.
  useEffect(() => {
    if (view.hand.length !== 13) return;
    setRaised(null);
    const timers = Array.from({ length: 13 }, (_, i) => setTimeout(() => sfx.deal(), i * DEAL_STEP_MS));
    return () => timers.forEach(clearTimeout);
    // Only a new round deals; the hand shrinking must not replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.roundNumber]);

  // Sound follows what is on screen, not what the server has already done.
  const shownCount = plays.length;
  const newest = plays.at(-1);
  const heard = useRef(newest?.card.id);
  useEffect(() => {
    if (!newest || heard.current === newest.card.id) return;
    heard.current = newest.card.id;
    if (isPig(newest.card)) sfx.pig();
    else sfx.play(newest.card.suit === plays[0]!.card.suit ? "single" : "pair");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownCount, newest?.card.id]);

  useEffect(() => {
    if (stage !== "collect" || !lastTrick) return;
    const mine = lastTrick.winner === me;
    const pigPlayer = lastTrick.plays.find((p) => isPig(p.card))?.seat;
    // Land with the cards, not with their take-off.
    const timer = setTimeout(() => {
      if (outcome.kind === "allHearts") sfx.victory();
      else if (outcome.kind === "pig") {
        if (mine) buzz([60, 40, 120]);
        if (pigPlayer === me && !mine) sfx.kittyCapture();
        else sfx.pig();
      } else if (outcome.kind === "sheep") sfx.sheep();
      else if (outcome.delta > 0) {
        sfx.weight(outcome.delta);
        if (mine) buzz(25);
      } else if (outcome.delta < 0) sfx.points(-outcome.delta);
    }, COLLECT_MS * 0.7);
    return () => clearTimeout(timer);
  }, [stage, lastTrick, outcome, me]);

  const refuse = useCallback((id: string, text: string) => {
    sfx.reject();
    buzz([15, 30, 15]);
    setRefused((prev) => ({ id, text, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);

  const play = async (card: StandardCard, from: { x: number; y: number }) => {
    if (!legal?.has(card.id)) return;
    const arena = arenaRef.current!.getBoundingClientRect();
    setMyOrigin({ x: from.x - arena.left - arena.width / 2, y: from.y - arena.top - arena.height / 2 });
    setPending({ cardId: card.id, round: view.roundNumber });
    setRaised(null);
    buzz(12);
    const result = await client.send({ type: "PLAY_CARDS", cardIds: [card.id] });
    if (result.ok) return;
    setPending(null);
    refuse(card.id, result.error.message);
  };

  const playRaised = () => {
    const el = raisedCard && document.querySelector(`[data-card-id="${raisedCard.id}"]`);
    if (!raisedCard || !el) return;
    const r = el.getBoundingClientRect();
    void play(raisedCard, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
  };

  const seatOf = (position: RelativePosition) => SEATS.find((s) => relativePosition(me, s) === position)!;
  const renderSeat = (seat: Seat) => (
    <GongzhuSeat
      info={meta.seats[seat]!}
      name={seat === me ? (zhOnly ? "你" : "You") : nameOf(seat)}
      pile={piles[seat]!}
      total={totalsBefore[seat]!}
      isTurn={view.turn === seat && stage === "idle" && pendingCard === null}
      leading={view.history.length > (roundOver ? 1 : 0) && totalsBefore[seat] === best}
      hit={stage === "collect" && outcome.kind === "pig" && lastTrick?.winner === seat}
      reaction={reactions[seat] ?? null}
      mine={seat === me}
    />
  );

  const suitText = ledSuit && (zhOnly ? `${SUIT_ICON[ledSuit]} ${SUIT_NAME_ZH[ledSuit]}` : SUIT_ICON[ledSuit]);
  const canFollow = ledSuit !== null && view.hand.some((c) => c.suit === ledSuit);
  const opening = view.completedTricks.length === 0 && view.currentTrick.length === 0;
  const leaderName = view.firstLeader === me ? (zhOnly ? "你" : "You") : nameOf(view.firstLeader);
  const reason = view.roundNumber === 1 ? (zhOnly ? "持♠2" : "2♠") : zhOnly ? "上局吃猪" : "had the pig";
  let prompt: string | null = null;
  if (refused) prompt = refused.text;
  else if (myTurn && ledSuit === null) prompt = opening ? (zhOnly ? `你先出（${reason}）` : `You lead (${reason})`) : zhOnly ? "你先出，任意牌" : "Your lead: any card";
  else if (myTurn) prompt = canFollow ? (zhOnly ? `跟 ${suitText}` : `Follow ${suitText}`) : zhOnly ? `没有 ${suitText}，随便垫！` : `No ${suitText} left: dump anything!`;
  else if (opening) prompt = zhOnly ? `${leaderName}先出（${reason}）` : `${leaderName} leads (${reason})`;

  const landing = stage === "collect" && lastTrick?.winner === me && (outcome.kind === "pig" || Math.abs(outcome.delta) >= 50);

  return (
    <div className="gz-screen relative flex h-dvh flex-col overflow-hidden" data-testid="gongzhu-screen">
      <header className="flex shrink-0 items-center gap-1.5 px-2 pt-2 text-xs sm:px-5 sm:pt-3 sm:text-sm">
        <span className="rounded-full border border-white/15 bg-black/50 px-3 py-1.5 font-semibold">
          <Zh placement="bottom">拱猪</Zh> · {zhOnly ? `第${view.roundNumber}局` : `Round ${view.roundNumber}`}
        </span>
        {!connected && (
          <span className="rounded-full bg-amber-300 px-2.5 py-1 font-semibold text-amber-950" role="status" data-testid="reconnecting">
            {zhOnly ? "重连中…" : "Reconnecting…"}
          </span>
        )}
        <span className="ml-auto flex gap-1.5">
          <HeaderButton label={zhOnly ? "记分表" : "Scores"} testId="scores-button" onClick={() => setSheet("scores")}>
            {zhOnly ? "记分" : "Scores"}
          </HeaderButton>
          <HeaderButton
            label={muted ? (zhOnly ? "打开音效" : "Turn sound on") : zhOnly ? "静音" : "Mute"}
            testId="sound-toggle"
            onClick={() => {
              setMuted(sfx.toggleMuted());
              sfx.select();
            }}
          >
            {muted ? "🔇" : "🔊"}
          </HeaderButton>
          <HeaderButton label={zhOnly ? "菜单" : "Menu"} testId="menu-button" onClick={() => setSheet("menu")}>
            ☰
          </HeaderButton>
        </span>
      </header>

      {/* Phones: the three opponents share a row above the table. Larger screens: they sit around it. */}
      <main className="grid min-h-0 flex-1 grid-cols-3 grid-rows-[auto_minmax(0,1fr)] items-center gap-x-1.5 gap-y-2 px-2 py-2 sm:grid-cols-[11rem_1fr_11rem] sm:gap-4 sm:px-5">
        <div className="z-10 col-start-1 row-start-1 min-w-0 self-start sm:row-start-2 sm:self-center">{renderSeat(seatOf("left"))}</div>
        <div className="z-10 col-start-2 row-start-1 flex min-w-0 justify-center self-start">{renderSeat(seatOf("top"))}</div>
        <div className="z-10 col-start-3 row-start-1 min-w-0 self-start sm:row-start-2 sm:self-center">{renderSeat(seatOf("right"))}</div>
        <div className="col-span-3 row-start-2 h-full max-h-[26rem] min-h-0 self-center sm:col-span-1 sm:col-start-2 sm:max-h-none">
          <GongzhuTrick arenaRef={arenaRef} me={me} plays={plays} stage={stage} outcome={outcome} myOrigin={myOrigin} myTurn={myTurn} nameOf={nameOf} />
        </div>
      </main>

      <div className="relative z-20 flex shrink-0 items-end gap-2 px-2 sm:mx-auto sm:w-full sm:max-w-3xl">
        {renderSeat(me)}
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1 pb-0.5">
          {prompt && (
            <span
              key={prompt}
              className={`callout-pop max-w-full rounded-full px-3 py-1 text-center text-xs font-semibold shadow-md sm:text-sm ${refused ? "bg-rose-600 text-white" : "bg-black/55 text-white"}`}
              role={refused ? "alert" : "status"}
              data-testid="prompt"
            >
              {prompt}
            </span>
          )}
          {myTurn && (
            <button
              type="button"
              className={`btn btn-gold w-full max-w-44 touch-manipulation !rounded-full !py-2.5 text-base ${raisedCard ? "turn-pulse" : ""}`}
              disabled={!raisedCard}
              onClick={playRaised}
              data-testid="play-button"
            >
              {zhOnly ? "出牌" : "Play"} {raisedCard && `${raisedCard.rank}${SUIT_ICON[raisedCard.suit]}`}
            </button>
          )}
        </div>
        <ReactionMenu onReact={(emoji) => void client.sendReaction?.(emoji)} align="right" />
      </div>

      <GongzhuHand
        key={view.roundNumber}
        cards={hand}
        raised={raised}
        onRaise={setRaised}
        onPlay={(card, from) => void play(card, from)}
        myTurn={myTurn}
        legal={legal}
        onIllegal={(card) => refuse(card.id, zhOnly ? `必须跟 ${suitText}` : `You still have ${suitText}`)}
        refused={refused}
      />

      {landing && <div className={`gz-flash ${outcome.delta > 0 ? "gz-flash-bad" : "gz-flash-good"}`} aria-hidden />}

      {sheet === "scores" && (
        <ModalShell title={<Bi zh="记分" en="Scores" zhOnly={zhOnly} placement="bottom" />} ariaLabel="Scores" testId="score-sheet" onClose={() => setSheet(null)}>
          <ScoreSheet view={view} meta={meta} />
        </ModalShell>
      )}
      {sheet === "menu" && (
        <ModalShell title={zhOnly ? `房间 ${roomCode}` : `Room ${roomCode}`} ariaLabel="Menu" testId="gongzhu-menu" onClose={() => setSheet(null)}>
          <Menu zhOnly={zhOnly} onLeave={onLeave} />
        </ModalShell>
      )}
      {showSummary && (
        <GongzhuSummary
          view={view}
          meta={meta}
          onContinue={() => void client.send({ type: "READY_FOR_NEXT_ROUND" })}
          onEndGame={isHost ? onEndGame : undefined}
        />
      )}
    </div>
  );
}

function HeaderButton({ label, testId, onClick, children }: { label: string; testId: string; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      className="flex h-9 min-w-9 touch-manipulation items-center justify-center rounded-full border border-white/15 bg-black/50 px-2.5 font-semibold text-white active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300"
      aria-label={label}
      onClick={onClick}
      data-testid={testId}
    >
      {children}
    </button>
  );
}

const VALUES: { card: string; en: string; zh: string; value: string }[] = [
  { card: "🐷 Q♠", en: "The pig", zh: "猪", value: "+100" },
  { card: "🐑 J♦", en: "The sheep", zh: "羊", value: "−100" },
  { card: "🍀 10♣", en: "Doubles all you took; −50 if there is nothing to double", zh: "所得分数翻倍；没有分牌则 −50", value: "×2" },
  { card: "A♥ K♥ Q♥ J♥", en: "Big hearts", zh: "大红桃", value: "+50 +40 +30 +20" },
  { card: "10♥ – 5♥", en: "Each", zh: "每张", value: "+10" },
  { card: "4♥ 3♥ 2♥", en: "Nothing", zh: "无分", value: "0" },
  { card: "♥ × 13", en: "All the hearts", zh: "全红", value: "−200" },
];

function Menu({ zhOnly, onLeave }: { zhOnly: boolean; onLeave: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="space-y-4 text-sm">
      <p className="text-white/85">
        {zhOnly ? "分越低越好。有花色必须跟；没有就随便垫。同花色最大者收下整墩。" : "Lowest score wins. Follow the led suit if you can; if not, dump anything. The highest card of the led suit takes the trick."}
      </p>
      <dl className="space-y-1.5" data-testid="card-values">
        {VALUES.map((v) => (
          <div key={v.card} className="flex items-baseline gap-3">
            <dt className="w-24 shrink-0 font-bold">{v.card}</dt>
            <dd className="flex-1 text-white/70">{zhOnly ? v.zh : v.en}</dd>
            <dd className={`whitespace-nowrap font-bold tabular-nums ${v.value.startsWith("−") ? "text-emerald-300" : v.value.startsWith("+") ? "text-rose-300" : "text-white/80"}`}>{v.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-white/70">
        {zhOnly ? "点一下选牌，再点一下或向上滑出牌。左右滑动可换牌。" : "Tap a card to raise it, then tap again or flick it up to play. Slide sideways to run along your hand."}
      </p>
      <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
        <button type="button" className="btn btn-ghost" onClick={() => toggleChineseOnly()} data-testid="zh-only-toggle">
          {zhOnly ? "Show English" : "纯中文"}
        </button>
        {confirming ? (
          <span className="flex flex-1 flex-wrap items-center gap-2">
            <span className="text-white/80">{zhOnly ? "电脑会替你打，用同一名字可重新加入。" : "A bot will play for you. Rejoin with the same name."}</span>
            <button type="button" className="btn bg-rose-600 text-white" onClick={onLeave} data-testid="confirm-leave">
              {zhOnly ? "确认离开" : "Leave table"}
            </button>
          </span>
        ) : (
          <button type="button" className="btn btn-ghost ml-auto" onClick={() => setConfirming(true)} data-testid="leave-table">
            {zhOnly ? "离开" : "Leave table"}
          </button>
        )}
      </div>
    </div>
  );
}
