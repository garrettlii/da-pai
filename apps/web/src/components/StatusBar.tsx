import type { PlayerGameView } from "@shengji/game-engine";
import { SUIT_SYMBOL, SUIT_NAME } from "@shengji/game-engine";
import type { TableMeta } from "@shengji/shared";
import { isDealUpForGrabs, isRedSuit, PHASE_LABEL, seatName, teamLabel } from "../ui/labels";

function trumpSource(view: PlayerGameView): string {
  const trump = view.trump;
  if (!trump) return view.phase === "KITTY_TRUMP_REVEAL" ? "revealing kitty…" : "not declared";
  if (trump.source === "kitty-level-card") return "from kitty level card";
  if (trump.source === "kitty-frequency") return "kitty suit count";
  const d = view.declaration;
  if (!d) return "";
  return `${seatName(d.seat)} · ${d.kind}${view.trumpLocked ? " · locked" : ""}`;
}

function Item({ label, children, testId }: { label: string; children: React.ReactNode; testId?: string }) {
  return (
    <div className="flex flex-col leading-tight" data-testid={testId}>
      <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-100/70">{label}</span>
      <span className="font-semibold text-white">{children}</span>
    </div>
  );
}

export function StatusBar({ view, meta }: { view: PlayerGameView; meta: TableMeta }) {
  const trumpSuit = view.trumpSuit;
  const turnName = view.turn === null ? "—" : (meta.seats[view.turn]?.name ?? seatName(view.turn));
  const open = isDealUpForGrabs(view);
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-2 bg-emerald-950/80 px-4 py-2 text-sm shadow-lg" data-testid="status-bar">
      <Item label="Trump 主" testId="status-trump">
        {trumpSuit ? (
          <span className={`rounded bg-white px-1.5 ${isRedSuit(trumpSuit) ? "text-red-600" : "text-slate-900"}`}>
            {SUIT_SYMBOL[trumpSuit]} {SUIT_NAME[trumpSuit]}
          </span>
        ) : (
          <span className="text-white/70">—</span>
        )}{" "}
        <span className="text-xs font-normal text-emerald-100/80">{trumpSource(view)}</span>
      </Item>
      <Item label="Level 级牌" testId="status-level">
        打 {view.levelRank}
      </Item>
      {open ? (
        <Item label="Teams" testId="status-teams">
          <span className="text-amber-200">Undecided — first {view.levelRank} shown takes the deal (抢庄)</span>
        </Item>
      ) : (
        <>
          <Item label="Defending 庄家方" testId="status-defending">
            {teamLabel(view.defendingTeam)} · Lv {view.teamLevels[view.defendingTeam]}
          </Item>
          <Item label="Attacking 抓分方">
            {teamLabel(view.attackingTeam)} · Lv {view.teamLevels[view.attackingTeam]}
          </Item>
        </>
      )}
      <div className="rounded-lg bg-amber-300 px-3 py-1 text-amber-950 shadow" data-testid="attack-score">
        <span className="text-[10px] font-bold uppercase tracking-wide">Attackers</span>{" "}
        <span className="text-lg font-black">
          {view.attackerPoints} / {view.rules.baseAttackScore}
        </span>
      </div>
      <Item label="Dealer 庄" testId="status-dealer">
        {open ? "—" : (meta.seats[view.dealer]?.name ?? seatName(view.dealer))}
      </Item>
      <Item label="Turn" testId="status-turn">
        {turnName}
      </Item>
      <Item label={`Round ${view.roundNumber}`}>{PHASE_LABEL[view.phase]}</Item>
      <Item label="Mode">{view.rules.deckMode === "one-deck" ? "1 deck" : "2 decks"}</Item>
    </header>
  );
}
