import { analyzeLead, SUIT_NAME, type GameEvent, type PlayerGameView } from "@shengji/game-engine";
import type { TableMeta } from "@shengji/shared";
import { cardsText, cardText, seatName } from "./labels";

export type Tone = "info" | "good" | "warn" | "bad";

export interface LogEntry {
  id: number;
  text: string;
  tone: Tone;
}

function who(view: PlayerGameView, meta: TableMeta, seat: number): string {
  if (seat === view.seat) return "You";
  return meta.seats[seat]?.name ?? seatName(seat as 0 | 1 | 2 | 3);
}

/** Human-readable description of a public event (null for noisy ones like CARD_DEALT). */
export function describeEvent(event: GameEvent, view: PlayerGameView, meta: TableMeta, batch: readonly GameEvent[]): { text: string; tone: Tone } | null {
  switch (event.type) {
    case "ROUND_STARTED":
      return { text: `Round ${event.roundNumber}: Team ${event.defendingTeam} defends at level ${event.levelRank}; ${seatName(event.dealer)} deals.`, tone: "info" };
    case "TRUMP_DECLARED": {
      const d = event.declaration;
      const verb = d.kind === "pair" ? "反主" : "亮主";
      return { text: `${who(view, meta, d.seat)} ${verb}: ${cardsText(d.cards)} — ${SUIT_NAME[d.suit]}${d.kind === "pair" ? " (pair, locked)" : ""}.`, tone: "good" };
    }
    case "DEALER_CHANGED": {
      const name = who(view, meta, event.dealer);
      return { text: `${name} ${name === "You" ? "take" : "takes"} the deal (抢庄) — Team ${event.defendingTeam} defends.`, tone: "good" };
    }
    case "NO_DECLARATION_YET":
      return { text: `Nobody has shown a ${view.levelRank} — last call before a redeal.`, tone: "warn" };
    case "CARDS_REDEALT":
      return { text: `Nobody declared — reshuffling and dealing again (redeal #${event.redeals}).`, tone: "warn" };
    case "KITTY_REVEAL_STARTED":
      return { text: "Nobody declared. Revealing the kitty (翻底牌)…", tone: "warn" };
    case "KITTY_CARD_REVEALED":
      return { text: `Kitty card ${event.index + 1}: ${cardText(event.card)}`, tone: "info" };
    case "TRUMP_FINALIZED": {
      const t = event.trump;
      if (t.source === "kitty-level-card") return { text: `${cardText(t.card)} revealed — ${SUIT_NAME[t.suit]} is trump.`, tone: "good" };
      if (t.source === "kitty-frequency") return { text: `No level card in the kitty — ${SUIT_NAME[t.suit]} is trump by suit count.`, tone: "good" };
      return { text: `Trump is ${SUIT_NAME[t.suit]}.`, tone: "good" };
    }
    case "KITTY_PICKED_UP":
      return { text: `${who(view, meta, event.seat)} picked up the kitty and must bury ${event.count}.`, tone: "info" };
    case "KITTY_BURIED":
      return { text: `${who(view, meta, event.seat)} buried the kitty (扣底).`, tone: "info" };
    case "THROW_FAILED":
      return event.seat === view.seat
        ? { text: "Throw failed — weakest component must be played.", tone: "bad" }
        : { text: `${who(view, meta, event.seat)}'s throw (${cardsText(event.attempted)}) failed — weakest component played.`, tone: "warn" };
    case "CARDS_PLAYED": {
      if (!event.lead || event.cards.length < 2) return null;
      const failed = batch.some((e) => e.type === "THROW_FAILED" && e.seat === event.seat);
      if (failed) return null;
      const ctx = { levelRank: view.levelRank, trumpSuit: view.trumpSuit };
      const analysis = analyzeLead(event.cards, ctx, view.rules);
      if (analysis.ok && analysis.lead.kind === "throw") {
        return { text: `${event.seat === view.seat ? "Throw accepted" : `${who(view, meta, event.seat)} threw ${cardsText(event.cards)} — accepted`}.`, tone: "good" };
      }
      return null;
    }
    case "TRICK_COMPLETED":
      return {
        text: `${who(view, meta, event.winner)} won the trick${event.points ? ` (+${event.points}${event.attackersWon ? " to attackers" : ", defended"})` : ""}.`,
        tone: event.attackersWon && event.points > 0 ? "warn" : "info",
      };
    case "ROUND_ENDED":
      return { text: `Round over — attackers scored ${event.result.finalAttackScore}.`, tone: "info" };
    case "MATCH_WON":
      return { text: `Team ${event.team} wins the match!`, tone: "good" };
    default:
      return null;
  }
}
