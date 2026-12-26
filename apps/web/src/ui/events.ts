import { analyzeLead, SUIT_NAME, type GameEvent, type PlayerGameView, type Seat } from "@shengji/game-engine";
import type { TableMeta } from "@shengji/shared";
import { cardsText, cardText, playerDisplayName, stealTarget, SUIT_NAME_ZH, TEAM_NAME_ZH } from "./labels";

export type Tone = "info" | "good" | "warn" | "bad";

export interface LogEntry {
  id: number;
  text: string;
  zhText: string;
  tone: Tone;
}

function who(view: PlayerGameView, meta: TableMeta, seat: number, zhOnly = false): string {
  if (seat === view.seat) return zhOnly ? "你" : "You";
  return playerDisplayName(meta, seat as Seat, zhOnly);
}

/** Human-readable description of a public event (null for noisy ones like CARD_DEALT). */
export function describeEvent(
  event: GameEvent,
  view: PlayerGameView,
  meta: TableMeta,
  batch: readonly GameEvent[],
): { text: string; zhText: string; tone: Tone } | null {
  switch (event.type) {
    case "ROUND_STARTED": {
      const dealerEn = who(view, meta, event.dealer, false);
      const dealerZh = who(view, meta, event.dealer, true);
      return {
        text: `Round ${event.roundNumber}: Team ${event.defendingTeam} defends at level ${event.levelRank}; ${dealerEn} ${event.dealer === view.seat ? "deal" : "deals"}.`,
        zhText: `第${event.roundNumber}局：${TEAM_NAME_ZH[event.defendingTeam]}守庄（打${event.levelRank}）；${dealerZh}发牌。`,
        tone: "info",
      };
    }
    case "TRUMP_DECLARED": {
      const d = event.declaration;
      const verb = d.kind === "pair" ? "反主" : "亮主";
      return {
        text: `${who(view, meta, d.seat, false)} ${verb}: ${cardsText(d.cards)} — ${SUIT_NAME[d.suit]}${d.kind === "pair" ? " (pair, locked)" : ""}.`,
        zhText: `${who(view, meta, d.seat, true)}${verb}：${cardsText(d.cards, true)}（${SUIT_NAME_ZH[d.suit]}${d.kind === "pair" ? "，对子已锁" : ""}）。`,
        tone: "good",
      };
    }
    case "DEALER_CHANGED": {
      const nameEn = who(view, meta, event.dealer, false);
      const nameZh = who(view, meta, event.dealer, true);
      return {
        text: `${nameEn} ${nameEn === "You" ? "take" : "takes"} the deal (抢庄) — Team ${event.defendingTeam} defends.`,
        zhText: `${nameZh}抢庄成功 — ${TEAM_NAME_ZH[event.defendingTeam]}坐庄。`,
        tone: "good",
      };
    }
    case "NO_DECLARATION_YET":
      return {
        text: `Nobody has shown a ${stealTarget(view)} — last call before a redeal.`,
        zhText: `无人亮 ${stealTarget(view, true)} — 最后机会，否则重新发牌。`,
        tone: "warn",
      };
    case "CARDS_REDEALT":
      return {
        text: `Nobody declared — reshuffling and dealing again (redeal #${event.redeals}).`,
        zhText: `无人亮主 — 重新洗牌发牌（第${event.redeals}次重发）。`,
        tone: "warn",
      };
    case "REVOLTED":
      return {
        text: `${who(view, meta, event.seat, false)} revolted (造反) — reshuffling. The deal is up for grabs again (抢庄)!`,
        zhText: `${who(view, meta, event.seat, true)}造反 — 重新洗牌发牌，重新抢庄！`,
        tone: "warn",
      };
    case "KITTY_REVEAL_STARTED":
      return {
        text: "Nobody declared. Revealing the kitty (翻底牌)…",
        zhText: "无人亮主，开始翻底牌…",
        tone: "warn",
      };
    case "KITTY_CARD_REVEALED":
      return {
        text: `Kitty card ${event.index + 1}: ${cardText(event.card)}`,
        zhText: `底牌第${event.index + 1}张：${cardText(event.card, true)}`,
        tone: "info",
      };
    case "TRUMP_FINALIZED": {
      const t = event.trump;
      if (t.source === "kitty-level-card") {
        return {
          text: `${cardText(t.card)} revealed — ${SUIT_NAME[t.suit]} is trump.`,
          zhText: `翻出级牌 ${cardText(t.card, true)} — ${SUIT_NAME_ZH[t.suit]}为主。`,
          tone: "good",
        };
      }
      if (t.source === "kitty-frequency") {
        return {
          text: `No level card in the kitty — ${SUIT_NAME[t.suit]} is trump by suit count.`,
          zhText: `底牌无级牌 — 按花色数量，${SUIT_NAME_ZH[t.suit]}为主。`,
          tone: "good",
        };
      }
      return {
        text: `Trump is ${SUIT_NAME[t.suit]}.`,
        zhText: `确定主牌：${SUIT_NAME_ZH[t.suit]}。`,
        tone: "good",
      };
    }
    case "KITTY_PICKED_UP":
      return {
        text: `${who(view, meta, event.seat, false)} picked up the kitty and must bury ${event.count}.`,
        zhText: `${who(view, meta, event.seat, true)}拿底牌，需扣${event.count}张。`,
        tone: "info",
      };
    case "KITTY_BURIED":
      return {
        text: `${who(view, meta, event.seat, false)} buried the kitty (扣底).`,
        zhText: `${who(view, meta, event.seat, true)}完成扣底。`,
        tone: "info",
      };
    case "THROW_FAILED":
      return event.seat === view.seat
        ? {
            text: `Throw failed — forced to play ${cardsText(event.forced)}.`,
            zhText: `甩牌失败 — 强制出最小牌组 ${cardsText(event.forced, true)}。`,
            tone: "bad",
          }
        : {
            text: `${who(view, meta, event.seat, false)}'s throw (${cardsText(event.attempted)}) failed — forced ${cardsText(event.forced)}.`,
            zhText: `${who(view, meta, event.seat, true)}甩牌（${cardsText(event.attempted, true)}）失败 — 强制出 ${cardsText(event.forced, true)}。`,
            tone: "warn",
          };
    case "CARDS_PLAYED": {
      const failed = batch.some((e) => e.type === "THROW_FAILED" && e.seat === event.seat);
      if (failed) return null;
      const actorEn = who(view, meta, event.seat, false);
      const actorZh = who(view, meta, event.seat, true);
      if (event.lead) {
        if (event.cards.length >= 2) {
          const ctx = { levelRank: view.levelRank, trumpSuit: view.trumpSuit };
          const analysis = analyzeLead(event.cards, ctx, view.rules);
          if (analysis.ok && analysis.lead.kind === "throw") {
            return {
              text: event.seat === view.seat ? `Throw accepted: ${cardsText(event.cards)}.` : `${actorEn} threw ${cardsText(event.cards)} — accepted.`,
              zhText: event.seat === view.seat ? `甩牌成功：${cardsText(event.cards, true)}。` : `${actorZh}甩牌 ${cardsText(event.cards, true)} — 成功。`,
              tone: "good",
            };
          }
        }
        return {
          text: `${actorEn} led ${cardsText(event.cards)}.`,
          zhText: `${actorZh}首出 ${cardsText(event.cards, true)}。`,
          tone: "info",
        };
      }
      return {
        text: `${actorEn} played ${cardsText(event.cards)}.`,
        zhText: `${actorZh}出牌 ${cardsText(event.cards, true)}。`,
        tone: "info",
      };
    }
    case "TRICK_COMPLETED":
      return {
        text: `${who(view, meta, event.winner, false)} won the trick${event.points ? ` (+${event.points}${event.attackersWon ? " to attackers" : ", defended"})` : ""}.`,
        zhText: `${who(view, meta, event.winner, true)}赢下此轮${event.points ? `（+${event.points}分${event.attackersWon ? "，抓分方得分" : "，庄家保分"}）` : ""}。`,
        tone: event.attackersWon && event.points > 0 ? "warn" : "info",
      };
    case "ROUND_ENDED":
      return {
        text: `Round over — attackers scored ${event.result.finalAttackScore}.`,
        zhText: `本局结束 — 抓分方总分 ${event.result.finalAttackScore}分。`,
        tone: "info",
      };
    case "MATCH_WON":
      return {
        text: `Team ${event.team} wins the match!`,
        zhText: `${TEAM_NAME_ZH[event.team]}过A获胜！`,
        tone: "good",
      };
    default:
      return null;
  }
}
