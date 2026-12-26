# Sheng Ji Web Game

This repository implements a four-player multiplayer 升级 / Sheng Ji game.

Read and follow GAMERULES.md before implementing or modifying any game logic.
The rules in GAMERULES.md are authoritative, even where they differ from common
Wikipedia or Tractor variants.

The same rooms also play 拱猪 / Gong Zhu. GONGZHU.md is authoritative for that
game (engine code in packages/game-engine/src/gongzhu); everything below about
Sheng Ji rules does not apply to it.

## Core architecture

- TypeScript throughout.
- Game rules belong in packages/game-engine.
- The game engine must not depend on React, Socket.IO, or the DOM.
- The server is authoritative.
- Clients send intentions; they never determine authoritative legality.
- Never expose opponents' hands, the buried kitty, future deck order, or hidden
  throw-validation information to clients.
- Prefer pure functions and discriminated unions.
- Centralize card ranking, effective suits, pairs, tractors, throws, scoring,
  and role transitions.

## Development workflow

Implement in this order:

1. Domain/card model.
2. One-deck game without throws.
3. One-deck throws.
4. Two-deck pairs and tractors.
5. Structural following.
6. Two-deck throws.
7. Engine tests.
8. React table UI.
9. Realtime multiplayer.
10. Four-client E2E testing.
11. Room-code system.
12. Polish.

Do not begin with room infrastructure.

After making changes:
- run relevant unit tests;
- run type checking;
- fix failures rather than ignoring them;
- add regression tests for rule bugs.

## Critical house rules

- Support both 1-deck and 2-deck modes.
- No 无主.
- Jokers never declare or change trump.
- A single level card establishes trump.
- Another single cannot override it.
- In 2-deck mode, an identical pair of level cards can override a single.
- A pair cannot override another pair.
- If nobody declares trump, reveal 底牌 sequentially.
- A revealed level card sets its suit as trump.
- Players may declare while the kitty is being revealed.
- If the whole kitty contains no level card, the most frequent suit wins.
- A frequency tie goes to the tied suit whose latest card was revealed last.
- 1-deck: 54 cards, 12/player, 6 kitty, scoring unit 40, no pairs/tractors.
- 2-deck: 108 cards, 25/player, 8 kitty, scoring unit 80.
- Failed 甩牌 forces the weakest intact component.
- If attackers win the final trick, buried point cards count ×2.
- There are no pair/tractor-specific kitty multipliers.
- Round outcome on the final attack score (unit U = 40 1-deck, 80 2-deck):
  below U the defenders hold and keep defending: 1-deck 0 → +2, 5–35 → +1;
  2-deck 0 → +3, 5–35 → +2, 40–75 → +1. At U or more the attackers take over
  the defense and gain floor(score / U) − 1 levels.
- Defenders hold → dealer's partner deals next. Attackers take over → next seat.
- First round only (抢庄): whoever's declaration sets trump takes the deal and
  their team defends; a 2-deck pair override takes the deal over; nobody
  declaring means a redeal (no kitty reveal in round 1).
- 造反 (revolt): from the end of dealing until the dealer buries, a player whose
  current hand holds 0 points (1-deck) or at most 15 (2-deck) may force a redeal.
  The dealer's hand includes the kitty once picked up. The deal is then up for
  grabs (抢庄) again, each team declaring its own level; nobody declaring means
  another redeal.
- Levels cap at Ace. A team wins the match only by holding the defense at Ace.

If anything appears ambiguous, consult GAMERULES.md. Do not silently substitute
another Sheng Ji variant.
