# 拱猪 Gong Zhu — rules

Authoritative rules for the Gong Zhu game in this repository. Sheng Ji has its own
spec in [`GAMERULES.md`](GAMERULES.md); nothing there applies here.

## Table

- Four players, each for themselves. No teams, no trump, no jokers.
- One 52-card deck, 13 cards each. Ace is high, 2 is low.
- **Low score wins.** Points are "weight"; you want as little as possible.
- There is no end. Each round's score is added to a running total, and play
  continues until people stop. The host can end the game and return to the lobby
  between rounds.

## Play

- The leader plays any card. Everyone else must follow the led suit if they can;
  with none left, they may play anything.
- The highest card **of the led suit** takes the trick. An off-suit card never wins.
- The trick's winner takes all four cards and leads the next trick.
- Round 1 is led by the holder of 2♠ (who may lead any card). Every later round is
  led by whoever took the pig (Q♠) in the previous round.

## Scoring (per player, per round)

| Cards taken | Score |
| --- | --- |
| Q♠, the pig (猪) | +100 |
| J♦, the sheep (羊) | −100 |
| A♥ / K♥ / Q♥ / J♥ | +50 / +40 / +30 / +20 |
| 10♥ 9♥ 8♥ 7♥ 6♥ 5♥ | +10 each |
| 4♥ 3♥ 2♥ | 0 |
| All thirteen hearts | −200 **instead of** the usual +200 |
| 10♣, the clover (草花) | doubles everything else taken; −50 if there is nothing to double |

Details:

- "Nothing to double" means no pig, no sheep and no heart worth points. 2♥ 3♥ 4♥
  don't count, so 10♣ + 3♥ is −50.
- Pig + sheep cancel to 0, but they are still something to double: with 10♣ the
  round scores 0, not −50.
- All thirteen hearts does **not** flip the pig: with the pig it is −200 + 100 = −100.
- 10♣ doubles the all-hearts score too: −200 becomes −400.
- There is no exposing (卖) of cards before play.

## What everyone can see

Scoring cards a player has taken lie face up for the rest of the round: the pig, the
sheep, 10♣, and every heart, including 4♥, 3♥ and 2♥. Hands stay hidden.
