/**
 * Tutorial coaching: a short contextual explanation of what is happening and
 * what the player can do, computed from their own view only.
 */
import {
  analyzeLead,
  determineTrickWinner,
  getEffectiveSuit,
  isLevelCard,
  partnerOf,
  SUIT_NAME,
  SUIT_SYMBOL,
  teamOf,
  totalPoints,
  type PlayerGameView,
  type Seat,
} from "@shengji/game-engine";
import { cardsText } from "./labels";

export interface TutorialTip {
  title: string;
  text: string;
  /** Rule of thumb or the next thing to do. */
  tip?: string;
}

const POINTS_REMINDER = "Points: every 5 is worth 5, every 10 and K is worth 10.";

export function tutorialTip(view: PlayerGameView, nameOf: (seat: Seat) => string): TutorialTip {
  const ctx = { levelRank: view.levelRank, trumpSuit: view.trumpSuit };
  const level = view.levelRank;
  const me = view.seat;
  const partner = nameOf(partnerOf(me));
  const defending = view.defendingTeam === teamOf(me);
  const unit = view.rules.baseAttackScore;
  const oneDeck = view.rules.deckMode === "one-deck";
  const holdsLevelCard = view.hand.some((c) => isLevelCard(c, level));
  const trumpCount = view.trumpSuit ? view.hand.filter((c) => getEffectiveSuit(c, ctx) === "trump").length : 0;
  const trumpOrder = view.trumpSuit
    ? `Trump, highest first: big joker, small joker, ${level}${SUIT_SYMBOL[view.trumpSuit]}, the other ${level}s, then ${SUIT_NAME[view.trumpSuit]} from A down. Trump beats every other suit.`
    : `Trump will be both jokers, every ${level}, and every card of the trump suit. Trump beats every other suit.`;
  const roleText = defending
    ? `You and ${partner} are defending: keep 5s, 10s and Ks away from the attackers. Hold them under ${unit} points and your team goes up a level and keeps defending; the fewer they get, the more you go up.`
    : `You and ${partner} are attacking: win tricks that hold 5s, 10s and Ks. Reach ${unit} points and your team takes over the defense; every further ${unit} also moves you up a level.`;

  // 抢庄 also happens after a 造反, when the teams may be at different levels.
  const stealWhen = view.roundNumber === 1 ? "In the first round" : "After a revolt";

  if (view.canRevolt) {
    const points = totalPoints(view.hand);
    return {
      title: "You can revolt (造反)",
      text: `Your hand holds ${points === 0 ? "no points: no 5, 10 or K" : `only ${points} points`}. You may revolt: the cards are shuffled and dealt again, and whoever shows their own team's level card first takes the deal.`,
      tip: defending ? "Your team already has the deal, so you may prefer to carry on." : "It's a chance to steal the deal. Press Revolt, or carry on as normal.",
    };
  }

  switch (view.phase) {
    case "DEALING_AND_DECLARING": {
      if (view.declaration) {
        const declarer = view.declaration.seat;
        const shown = cardsText(view.declaration.cards);
        const suit = SUIT_NAME[view.declaration.suit];
        const who = declarer === me ? "You" : nameOf(declarer);
        const deal = view.dealerByDeclaration ? `${declarer === me ? "you take" : `${nameOf(declarer)} takes`} the deal and the kitty` : null;
        return {
          title: `${suit} is trump`,
          text: `${who} showed ${shown}, so ${suit} is trump${deal ? ` and ${deal}` : ""}. ${trumpOrder}`,
          tip: oneDeck
            ? `With one deck a single can't be overridden, so trump is settled. You hold ${trumpCount} trump so far.`
            : `Someone holding a pair of ${level}s can still override a single (反主). You hold ${trumpCount} trump so far.`,
        };
      }
      if (view.dealerByDeclaration) {
        return holdsLevelCard
          ? {
              title: `You have a ${level} — grab the deal!`,
              text: `${stealWhen}, the first player to show their team's level card takes the deal (抢庄): its suit becomes trump, they pick up the kitty and lead the first trick, and their team defends.`,
              tip: `Be quick: click your ${level} in your hand, then press Declare (亮主) before a bot shows one.`,
            }
          : {
              title: "Dealing",
              text: `Cards are dealt one at a time. Your team is at level ${level}, so ${level}s are your level cards. ${stealWhen}, whoever shows their team's level card first takes the deal and picks trump.`,
              tip: `Watch your hand for a ${level}. ${trumpOrder}`,
            };
      }
      return holdsLevelCard
        ? {
            title: `You can declare trump`,
            text: `Showing a ${level} makes its suit trump for this round. Pick a suit you hold plenty of — more trump means more control.`,
            tip: `Click a ${level} in your hand, then press Declare (亮主) — or wait for more cards first (someone else may declare before you).`,
          }
        : {
            title: "Dealing",
            text: `If anyone shows a ${level}, its suit becomes trump. If nobody does, the kitty is turned over to choose it.`,
            tip: trumpOrder,
          };
    }
    case "KITTY_TRUMP_REVEAL":
      return {
        title: "Turning over the kitty (翻底牌)",
        text: `Nobody declared, so the kitty is revealed one card at a time. The first ${level} turned up sets trump; with none, the most common suit wins.`,
        tip: holdsLevelCard ? `You hold a ${level} — you can still declare now, before the kitty decides.` : undefined,
      };
    case "TRUMP_FINALIZATION":
      if (view.trump === null) {
        return {
          title: "Last call",
          text: `Nobody has shown a level card. If everyone passes, the cards are shuffled and redealt.`,
          tip: holdsLevelCard ? `You hold a ${level} — select it and press Declare now to take the deal.` : "You have nothing to declare, so press Pass.",
        };
      }
      return {
        title: "Override window (反主)",
        text: oneDeck
          ? "The declaration window is closing. With one deck a single can't be overridden, so there's nothing to do here."
          : `A single was shown. Anyone with an identical pair of ${level}s may override it now; a pair can't be overridden.`,
        tip: "Press Pass to move on.",
      };
    case "DEALER_BURY": {
      const size = view.rules.kittySize;
      if (view.dealer === me) {
        return {
          title: `Bury ${size} cards`,
          text: `You picked up the ${size}-card kitty, so you hold ${view.hand.length} cards. Choose ${size} to bury face down; they sit out the round.`,
          tip: `Good burials: low cards from a short side suit, so you run out of it and can trump it later. Avoid points — if the attackers win the last trick, buried points count double for them. Select ${size} cards, then press Enter.`,
        };
      }
      return {
        title: "Burying the kitty",
        text: `${nameOf(view.dealer)} picked up the kitty and is burying ${size} cards face down.`,
        tip: roleText,
      };
    }
    case "PLAYING": {
      const trick = view.currentTrick;
      const leadPlay = trick?.plays[0];
      if (view.turn === me && trick && !leadPlay) {
        const first = view.completedTricks.length === 0;
        return {
          title: "Your lead",
          text: `${first ? "As dealer you lead the first trick. " : ""}Lead a single card — everyone must follow its suit. Side-suit aces are safe winners; high trump pulls out the opponents' trump.`,
          tip: oneDeck
            ? "Advanced: a throw (甩牌) leads several cards of one suit at once. It only works if nobody can beat any of them — otherwise you're forced to play the weakest one. Select a card, then press Enter."
            : "Pairs and tractors (consecutive pairs) make strong leads. Select your cards, then press Enter.",
        };
      }
      if (view.turn === me && trick && leadPlay) {
        const analysis = analyzeLead(leadPlay.cards, ctx, view.rules);
        if (!analysis.ok) break;
        const lead = analysis.lead;
        const need = lead.cards.length;
        const suitName = lead.suit === "trump" ? "trump" : SUIT_NAME[lead.suit];
        const have = view.hand.filter((c) => getEffectiveSuit(c, ctx) === lead.suit).length;
        const winner = trick.plays[determineTrickWinner(trick.plays, ctx, view.rules)]!.seat;
        const points = totalPoints(trick.plays.flatMap((p) => p.cards));
        const pointsText = points > 0 ? ` (${points} points on the table)` : "";
        let text: string;
        if (have >= need) text = `${suitName === "trump" ? "Trump was" : `${suitName} was`} led, and you have ${have}, so you must play ${need === 1 ? "one" : need} of them.`;
        else if (have > 0) text = `You have only ${have} ${suitName} — you must play ${have === 1 ? "it" : "them all"} and fill the rest with anything.`;
        else if (lead.suit === "trump") text = "Trump was led and you have none left, so you may play anything.";
        else text = `You're out of ${suitName}, so you may play anything — a trump card beats every non-trump card (毙).`;
        const tip =
          teamOf(winner) === teamOf(me)
            ? `${winner === partnerOf(me) ? `Your partner ${partner}` : "You"} ${winner === me ? "are" : "is"} winning this trick${pointsText} — a good moment to add points.`
            : `${nameOf(winner)} (opponent) is winning${pointsText}. Beat it if you can; otherwise play your lowest card.`;
        return { title: "Your turn to follow", text, tip };
      }
      const last = view.completedTricks.at(-1);
      return {
        title: `Waiting for ${view.turn === null ? "the next trick" : nameOf(view.turn)}`,
        text: `${roleText} The attackers have ${view.attackerPoints} point${view.attackerPoints === 1 ? "" : "s"} so far.`,
        tip: last
          ? `Last trick: ${last.winner === me ? "you" : nameOf(last.winner)} won it${last.points > 0 ? `, with ${last.points} points` : " (no points in it)"}.`
          : POINTS_REMINDER,
      };
    }
    case "ROUND_SCORING": {
      const result = view.roundResult;
      if (!result) break;
      const bonus = result.kittyBonus > 0 ? ` plus ${result.kittyBonus} from the kitty, doubled because they won the last trick (抠底)` : "";
      const plural = (n: number) => `${n} level${n > 1 ? "s" : ""}`;
      const outcome = result.defendersHeld
        ? `They needed ${result.threshold} to take over, so the defenders, Team ${result.defendingTeam}, go up ${plural(result.defenderLevelsGained)} to ${result.defendingLevelAfter} and keep defending.`
        : result.levelsGained > 0
          ? `That's enough to take over the defense, plus ${plural(result.levelsGained)} up for Team ${result.attackingTeam}, to ${result.attackingLevelAfter}.`
          : `That's enough for Team ${result.attackingTeam} to take over the defense, at level ${result.attackingLevelAfter}.`;
      return {
        title: "Round over",
        text: `The attackers scored ${result.finalAttackScore}: ${result.capturedPoints} from tricks${bonus}. ${outcome}`,
        tip: "Defenders keep defending until the attackers reach the threshold. To win the match, a team must successfully defend at Ace. Press Continue.",
      };
    }
    case "MATCH_COMPLETE":
      return {
        title: "Match over",
        text: `Team ${view.matchWinner} passed Ace and won the match. That's the whole game!`,
        tip: "Head back to the home screen to create a room and play with friends.",
      };
  }
  return { title: "Sheng Ji", text: POINTS_REMINDER };
}
