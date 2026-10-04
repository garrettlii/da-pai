# Build a Multiplayer Sheng Ji / 升级 Web Game

Build a polished browser-based implementation of **升级 / Sheng Ji**, using the house rules specified below.

These house rules are authoritative. Do **not** silently substitute standard Wikipedia Tractor rules when they conflict with this specification.

The game must support:

- **1-deck mode**: 54 cards, 12 cards/player, 6-card 底牌
- **2-deck mode**: 108 cards, 25 cards/player, 8-card 底牌
- exactly 4 players
- fixed opposite-seat partnerships
- online multiplayer
- authoritative server-side rule enforcement
- reconnect support
- eventually a short room-code create/join system

Implement the room-code system **last**. First make the game engine correct and make a complete game playable locally/debug-mode.

---

# 1. Terminology

Use these concepts consistently.

## Defending team / 庄家方

The team whose level determines the current **level rank / 级牌**.

One player on that team is the dealer / 庄家.

## Attacking team / 抓分方

The opposing partnership.

They try to collect point cards.

Only the attacking team's captured points matter for scoring the round.

## Trump / 主

There is always a trump suit.

**This ruleset does not allow 无主 / no-trump.**

Jokers can never declare or change trump.

## Kitty / 底牌

The undealt cards:

- 6 cards in 1-deck mode
- 8 cards in 2-deck mode

## Throw / 甩牌

Leading multiple cards from the same effective suit at once because the leader believes the relevant components cannot be beaten.

---

# 2. Recommended stack

If the repository is empty, use:

- TypeScript
- pnpm workspaces
- React + Vite
- Node.js
- Socket.IO
- Fastify or Express
- Tailwind CSS
- Vitest
- Playwright

Suggested structure:

```text
apps/
  web/
  server/

packages/
  game-engine/
  shared/
```

The `game-engine` package must be pure TypeScript with no dependency on React, Socket.IO, the DOM, or browser state.

All rules must live in the engine.

The server is authoritative.

The client only sends intentions.

---

# 3. Game configuration

Create a central rules configuration.

Conceptually:

```ts
type DeckMode = "one-deck" | "two-deck";

interface RuleSet {
  deckMode: DeckMode;

  allowNoTrump: false;

  allowThrows: true;

  allowPairs: boolean;

  allowTractors: boolean;

  kittySize: number;

  cardsPerPlayer: number;

  baseAttackScore: number;

  kittyPointMultiplier: 2;

  allowPairToOverrideSingleTrump: boolean;

  allowPairToOverridePairTrump: false;

  jokersCanDeclareTrump: false;

  noBidKittyReveal: true;

  tiedKittySuitResolution: "last-revealed";

  failedThrowPolicy: "weakest-component";
}
```

Defaults:

```text
ONE_DECK:
54 cards
12 cards/player
6 kitty cards
100 total points
40-point base threshold
pairs disabled
tractors disabled

TWO_DECK:
108 cards
25 cards/player
8 kitty cards
200 total points
80-point base threshold
pairs enabled
tractors enabled
```

Do not implement a no-trump option.

---

# 4. Teams and seating

Use four seats:

```text
0 = North
1 = West
2 = South
3 = East
```

This array is counter-clockwise.

Next seat:

```ts
(seat + 1) % 4
```

Partners:

```ts
(seat + 2) % 4
```

Partnerships:

```text
Team A = North + South
Team B = West + East
```

---

# 5. Cards

Use standard 54-card decks:

- 52 standard cards
- small/black joker
- big/red joker

In two-deck mode there are two physical copies of every card.

Every physical card needs a unique ID.

Example:

```ts
type Suit = "clubs" | "diamonds" | "hearts" | "spades";

type Rank =
  | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10"
  | "J" | "Q" | "K" | "A";

type Card =
  | {
      id: string;
      deckIndex: number;
      kind: "standard";
      suit: Suit;
      rank: Rank;
    }
  | {
      id: string;
      deckIndex: number;
      kind: "joker";
      joker: "small" | "big";
    };
```

Use injectable randomness.

Tests must be able to use deterministic seeded RNG.

Production should use strong randomness.

---

# 6. Point cards

Point values:

```text
5  = 5 points
10 = 10 points
K  = 10 points
everything else = 0
```

Therefore:

```text
1 deck = 100 total points
2 decks = 200 total points
```

Point value is independent of trump and level rank.

If 10 is currently the level rank, every 10 is still worth 10 points.

---

# 7. Team levels

Each team has an independent level:

```text
2
3
4
5
6
7
8
9
10
J
Q
K
A
```

Both teams begin at `2`.

The current **defending team's level** determines the level rank for that round.

Example:

```text
Defending team level = 6
→ all 6s are level cards
```

A team wins the match when advancement takes it **past Ace**.

Reaching Ace alone does not immediately end the match.

---

# 8. Trump and effective suits

Suppose:

```text
level rank = 7
trump suit = clubs
```

Then the effective trump suit consists of:

1. big jokers
2. small jokers
3. 7♣
4. all other 7s
5. ordinary clubs

Trump ranking, highest first:

```text
big joker
small joker
7♣
7♠ / 7♥ / 7♦   ← equal strength
A♣
K♣
Q♣
J♣
10♣
9♣
8♣
6♣
5♣
4♣
3♣
2♣
```

The ordinary `7` position disappears because all 7s moved into trump.

All non-trump level cards also leave their original printed suits.

For example:

```text
7♥ is NOT hearts.
7♥ is trump.
```

Ordinary hearts therefore rank:

```text
A♥ K♥ Q♥ J♥ 10♥ 9♥ 8♥ 6♥ 5♥ 4♥ 3♥ 2♥
```

Create reusable functions:

```ts
getEffectiveSuit(card, round): EffectiveSuit
getCardStrength(card, round): CardStrength
compareCards(a, b, round): number
```

Never duplicate ranking logic throughout the codebase.

---

# 9. Dealing

## One deck

```text
54 total cards
12 cards × 4 players = 48
6-card kitty
```

## Two decks

```text
108 total cards
25 cards × 4 players = 100
8-card kitty
```

Cards are conceptually dealt one at a time counter-clockwise.

Trump may be declared during dealing.

For UX, dealing may be animated quickly rather than requiring manual draws.

The engine must still preserve logical deal order.

A player can only declare using cards they have already received.

---

# 10. 亮主 / declaring trump

There is no auction involving arbitrary bids.

Trump is declared using cards whose rank equals the current level rank.

Suppose everyone is 打 7.

If a player reveals:

```text
7♥
```

hearts becomes trump.

This is a **single declaration**.

A different single level card may NOT override an existing single declaration.

Example:

```text
Player A reveals 7♥
Player B later has 7♠

Player B cannot change trump to spades using only the single 7♠.
```

First valid single declaration wins unless legally overridden by a pair in two-deck mode.

---

# 11. Pair 反主 in two-deck mode

In two-deck mode, a player holding two identical copies of a level card may reveal the pair.

Example:

```text
7♣ + 7♣
```

A pair can override an existing single declaration.

Example:

```text
7♥
↓
later:
7♣ 7♣
↓
clubs becomes trump
```

A pair can **NOT** override another pair.

Example:

```text
7♣ 7♣ has established clubs.

Later somebody reveals:

7♠ 7♠

This does NOT change trump.
```

Once a pair declaration has established trump, trump is locked.

A player may reinforce their own earlier single if they later receive the second identical card:

```text
player previously revealed 7♥

later receives second 7♥

7♥7♥ becomes a pair declaration
```

That pair may override the current single declaration if appropriate.

Do not allow one player to combine cards with their partner.

---

# 12. Jokers and trump declaration

Jokers never declare trump.

Jokers never change trump.

There is no:

- 王反
- 小王反
- 大王反
- 无主

The only trump-declaration cards are cards whose printed rank equals the current level.

---

# 13. Nobody declares trump: 翻底牌

If dealing finishes without any player declaring trump, begin a public **kitty reveal phase**.

Do NOT simply choose a random suit.

Reveal kitty cards **one at a time, face up to all four players**.

Example while 打 2:

```text
K♥
8♣
Q♣
2♦
```

As soon as `2♦` is revealed:

```text
diamonds becomes trump
```

because it is a level card.

Stop revealing additional kitty cards.

---

# 14. Players may still declare during 翻底牌

While kitty cards are being revealed, players are still allowed to establish trump using level cards in their hands.

Example:

```text
Reveal:
K♥

Reveal:
8♣

Player reveals 2♠
→ spades becomes trump
→ stop revealing kitty cards
```

In two-deck mode, normal pair-over-single rules still apply.

If a single declaration occurs during the reveal, allow a brief opportunity for a legal pair override before finalizing trump.

Once a pair declaration establishes trump, lock trump immediately.

This mechanic is strategically important because a team may want to establish trump before more kitty information becomes public.

---

# 15. No level card appears in the entire kitty

If:

- every kitty card is revealed;
- nobody declares from their hand;
- no level-rank card appeared in the kitty;

then determine trump by suit frequency among the kitty's standard cards.

Example:

```text
♥: 1
♦: 0
♣: 3
♠: 2

→ clubs is trump
```

Jokers do not count toward any suit.

---

# 16. Kitty suit tie-breaker

If multiple suits tie for the highest frequency, use:

> **the tied suit whose most recent card was revealed last**

Example:

```text
Reveal order:

A♥
3♣
K♥
8♣
7♦
9♠
```

Final counts:

```text
hearts = 2
clubs = 2
diamonds = 1
spades = 1
```

Between hearts and clubs, the latest tied-suit card revealed was `8♣`.

Therefore:

```text
clubs becomes trump
```

Implement this deterministically and test it.

---

# 17. Picking up and reburying the kitty

After trump is finalized, the dealer receives all kitty cards.

## One deck

```text
12 + 6 = 18 cards
```

Dealer must bury exactly 6.

## Two decks

```text
25 + 8 = 33 cards
```

Dealer must bury exactly 8.

After burying:

```text
one deck → dealer returns to 12 cards
two decks → dealer returns to 25 cards
```

Only the dealer sees what they bury.

If kitty cards were publicly revealed during 翻底牌, preserve that public history, but do not reveal which cards the dealer later places into the new kitty.

The final buried kitty is hidden until/unless the final trick causes 抠底.

---

# 18. Pairs — two-deck mode only

Pairs do not exist in one-deck mode.

In two-deck mode, two physically distinct copies of the exact same printed card form a pair.

Examples:

```text
8♥ + 8♥ = pair

small joker + small joker = pair

big joker + big joker = pair
```

These are not pairs:

```text
8♥ + 8♠
7♥ + 7♠
big joker + small joker
```

Even though different level cards may have equal effective strength, they do not form a pair unless they are identical printed cards.

---

# 19. Tractors — two-deck mode only

A tractor is two or more consecutive pairs in the same effective suit.

Build explicit effective-rank ladders.

Do not determine tractors using ordinary printed-rank adjacency.

Example when level rank is 7:

```text
8♥8♥
6♥6♥
```

forms a tractor because 7 has moved out of hearts.

But:

```text
7♥7♥
6♥6♥
```

does not form a hearts tractor because the 7s are trump.

Trump tractors use the trump rank ladder.

Implement:

```ts
buildEffectiveRankLadder(...)
isPair(...)
isTractor(...)
```

as central engine functions.

---

# 20. One-deck mode has no pairs or tractors

With one deck there cannot be duplicate cards.

Therefore disable:

- pair leads
- pair-follow requirements
- tractors
- tractor-follow requirements
- pair bidding

Throws are still supported.

This should substantially simplify one-deck throw logic.

Do not emulate fake pairs using same-rank cards of different suits.

---

# 21. Trick play: general suit-following rule

Every play uses **effective suits**, not printed suits.

If a player leads `n` cards from an effective suit:

- if the responding player has at least `n` cards in that effective suit, all `n` response cards must come from that suit;
- if they have fewer than `n`, they must play every card they possess in that effective suit and fill the remaining slots with anything.

A player may never discard another suit while keeping an unused card of the led effective suit.

---

# 22. Single-card tricks

For a single lead:

- players must follow effective suit if able;
- a player void in that suit may discard or play trump;
- trump beats non-trump;
- otherwise highest card in led effective suit wins.

Equal-strength cards are won by the card played first.

This matters because non-trump level cards can have equal trump strength.

---

# 23. Following pairs — two-deck mode

If a pair is led:

1. follow the effective suit;
2. if the player has a pair in that suit, they must play a pair;
3. if they do not have a pair, they may play two singles from the suit;
4. if they have fewer than two cards in the suit, they must exhaust the suit and fill the rest.

A trump pair can ruff a non-trump pair only when the player is legally void enough to use trump.

Two unrelated trump singles do not count as a pair.

---

# 24. Following tractors — two-deck mode

If a `k`-pair tractor is led, the response has `2k` cards.

Prioritize structure:

1. if the player can form a `k`-pair tractor in the led effective suit, they must do so;
2. otherwise use the strongest/maximal tractor structure available;
3. then maximize remaining pairs;
4. then singles;
5. if there are insufficient cards in the suit, exhaust the suit and fill the rest.

Do not implement this with special cases for only 2-pair tractors.

Create a general structural-response validator.

A trump response can beat a tractor only if it satisfies the required tractor structure.

---

# 25. 甩牌 / throws

Throws are supported in both modes.

All cards in a throw must belong to the same effective suit.

The authoritative server can inspect all hidden hands to determine whether a throw succeeds.

The client must never receive information about the hidden card that caused a throw to fail.

---

# 26. One-deck throws

One-deck throws contain only singles.

Example:

```text
A♥ K♥ Q♥
```

The throw succeeds only if the selected cards form an unbeatable set according to the remaining cards held by opponents.

Conceptually, the leader must possess the relevant highest remaining cards of that effective suit.

Example:

If the player tries:

```text
K♥ Q♥
```

but an opponent still holds:

```text
A♥
```

the throw fails.

Because there are no duplicate cards, pair/tractor decomposition is unnecessary.

---

# 27. Two-deck throws

In two-deck mode, a throw may contain:

- singles
- pairs
- tractors
- combinations of those structures

Example:

```text
K♦
Q♦Q♦
10♦10♦
```

Parse the attempted throw into canonical components.

Recommended canonical decomposition priority:

1. longest tractors
2. remaining pairs
3. remaining singles

A component is unsafe if an opponent can beat that component with the same structural type in the same effective suit.

Examples:

- single threatened by stronger single
- pair threatened by stronger pair
- 2-pair tractor threatened by stronger 2-pair tractor

A successful throw requires every relevant component to be safe.

---

# 28. Failed throw rule

This house rule is important:

> **If a throw fails, the player does not choose what to lead. They must lead the weakest component of the failed throw.**

Interpret "weakest card" structurally in two-deck mode.

Do not split a valid pair or tractor merely to punish the player.

Examples:

## One deck

Attempt:

```text
A♦
K♦
J♦
```

If the throw fails and `J♦` is the weakest relevant failed component:

```text
J♦
```

must be played.

## Two decks

Attempt:

```text
K♦
10♦10♦
```

If both components are beatable and the pair is the weaker component according to the effective rank/component comparison:

```text
10♦10♦
```

must be played.

Not one isolated `10♦`.

Centralize this rule behind:

```ts
resolveFailedThrow(...)
```

so the policy can be changed later if desired.

Do not reveal:

- which opponent caused the failure;
- which hidden cards beat the attempted throw.

The UI should simply say something like:

```text
Throw failed. Weakest component must be played.
```

---

# 29. Throw response structure

In one-deck mode this is simple:

- respond with the same number of cards;
- obey effective-suit exhaustion;
- a full trump response may ruff when legally void.

In two-deck mode, preserve structural obligations.

Use the canonical lead decomposition:

1. tractors
2. pairs
3. singles

The responder must match as much required structure as their hand permits while obeying effective-suit requirements.

Centralize all throw validation and comparison logic.

Add extensive tests.

---

# 30. Attacking-team points

Only the attacking team accumulates score.

Whenever the attacking team wins a trick:

```text
add all 5 / 10 / K point values in that trick
```

When the defending team wins a trick:

```text
those point cards do not count toward attack score
```

Display the running attack score prominently.

One deck:

```text
Attackers: 25 / 40
```

Two decks:

```text
Attackers: 65 / 80
```

---

# 31. 抠底 / final-trick kitty scoring

Kitty scoring depends **only on who wins the final trick**.

It does NOT depend on who eventually wins the round.

If the defending team wins the final trick:

```text
kitty contributes 0 attack points
```

If the attacking team wins the final trick:

1. reveal the final buried kitty;
2. calculate all point-card value in the kitty;
3. multiply those kitty points by exactly `2`;
4. add the result to the attacking team's score.

Example:

```text
Kitty contains:

K = 10
10 = 10
5 = 5

kitty points = 25

attackers win final trick

kitty bonus = 25 × 2 = 50
```

There are NO special multipliers for:

- pair
- tractor
- long tractor
- throw

Always:

```text
kitty multiplier = ×2
```

This is true in both one-deck and two-deck modes.

---

# 32. Round scoring

This house rule intentionally differs from common Wikipedia scoring tables.

Do NOT give the defending team level advancement because the attacking team scored poorly.
The one exception is the defender shutout below, a house rule added by the project owner.

Use:

```ts
base =
  deckMode === "one-deck"
    ? 40
    : 80;
```

At the end of the round, after possible doubled kitty points:

```text
attackScore < base:
    attacking team advances 0 levels

base <= attackScore < 2×base:
    attacking team advances 1 level

2×base <= attackScore < 3×base:
    attacking team advances 2 levels

3×base <= attackScore < 4×base:
    attacking team advances 3 levels

...and so on
```

Equivalent algorithm:

```ts
const levelsAdvanced = Math.floor(attackScore / base);
```

Examples:

## Two decks

```text
0–75 points   → +0
80–155        → +1
160–235       → +2
240–315       → +3
...
```

So reaching `160` means the attackers effectively **skip a level**.

Example:

```text
attackers are at level 5
score = 160

5 → 7
```

## One deck

```text
0–35 points   → +0
40–75         → +1
80–115        → +2
120–155       → +3
...
```

So reaching `80` means the attackers skip a level.

Example:

```text
attackers are at level 5
score = 80

5 → 7
```

Point totals naturally occur in increments of 5.

## Defender shutout (house rule, added by the project owner)

If the defenders hold the attackers to almost nothing, the **defending team** jumps
**2 levels**, mirroring the attackers' 2-level jump:

```text
ONE_DECK:  finalAttackScore = 0    → defenders +2
TWO_DECK:  finalAttackScore <= 40  → defenders +2
any other score                    → defenders +0
```

```ts
const defenderLevels =
  finalAttackScore <= (deckMode === "one-deck" ? 0 : 40) ? 2 : 0;
```

- Use the final attack score, after any doubled kitty points.
- There is no 1-level defender advance. In one-deck mode, 5–35 points gives the
  defenders nothing, and so does 45–75 in two-deck mode.
- A shutout score is always below the base threshold, so at most one team advances
  in a round.
- Roles still switch afterwards (§33). The shutout team attacks next round at its
  new level.
- A shutout that takes the defenders past Ace wins the match (§35).

Examples:

```text
two decks, Team A defending at level 5
attackers score 40
→ Team A advances 5 → 7

one deck, Team A defending at level 9
attackers score 5
→ nobody advances
```

---

# 33. Team roles after every round

The two teams switch roles after each round.

The current **attacking team becomes the defending team for the next round**.

The current **defending team becomes the attacking team**.

This happens whether or not the attackers reached the base threshold.

The only question is which team's level, if either, increased before the roles switch.

Example:

```text
Team A defending at level 6
Team B attacking at level 4

Team B scores 55 in two-deck mode.

55 < 80
→ Team B gets no level increase.
→ Team B remains level 4.

Next round:
Team B is defending at level 4.
Team A is attacking.
```

Another example:

```text
Team B scores 170.

170 >= 160
→ Team B advances two levels.
4 → 6.

Next round:
Team B defends at level 6.
Team A attacks.
```

Shutout example:

```text
Team A defending at level 6
Team B attacking at level 4

Team B scores 30 in two-deck mode.

30 <= 40
→ Team A advances two levels.
6 → 8.

Next round:
Team B defends at level 4.
Team A attacks at level 8.
```

This role-switch behavior is authoritative.

Do not implement the more common rule where successful defenders remain defenders and advance.

---

# 34. Dealer transition

Because teams switch roles every round, the dealer must move to the opposing partnership.

Default deterministic rule:

```ts
nextDealer = (currentDealer + 1) % 4;
```

With the defined seat order, this moves the deal counter-clockwise to a player on the other team.

Thus:

```text
North → West → South → East → North
```

This also guarantees that the next dealer belongs to the new defending team.

Keep this function isolated so dealer rotation can be changed later if needed.

## First round: 抢庄 / stealing the deal (house rule, added by the project owner)

At the start of the match both teams are at level 2, so no dealer or defending
team is fixed in advance. Everyone races to show a 2:

- Whoever's declaration ends up setting trump becomes the dealer. They pick up
  the kitty, bury, and lead the first trick. Their partner defends with them.
- In two-deck mode, a pair 反主 by another player takes over both trump and the
  deal. Reinforcing your own single into a pair keeps the deal.
- If nobody declares by the end of dealing (after a short last call), shuffle
  and redeal. There is no 翻底牌 in the first round.
- From round 2 on, the dealer rotates as above.

---

# 35. Match victory

Apply advancement before starting the next round.

If level advancement takes either team past Ace (attackers by score, or defenders by a shutout):

```text
that team wins the match immediately
```

Examples:

```text
K + 1 → A
match continues

A + 1 → match victory

Q + 2 → match victory
```

---

# 36. Game state machine

Use explicit phases.

Recommended:

```ts
type GamePhase =
  | "WAITING_FOR_PLAYERS"
  | "DEALING_AND_DECLARING"
  | "KITTY_TRUMP_REVEAL"
  | "TRUMP_FINALIZATION"
  | "DEALER_KITTY_PICKUP"
  | "DEALER_BURY"
  | "PLAYING"
  | "ROUND_SCORING"
  | "MATCH_COMPLETE";
```

Avoid piles of unrelated boolean flags.

Every command must validate the current phase.

---

# 37. Engine commands

Use commands rather than letting UI code mutate state.

For example:

```ts
type GameCommand =
  | {
      type: "DECLARE_TRUMP";
      playerId: string;
      cardIds: string[];
    }
  | {
      type: "ADVANCE_KITTY_REVEAL";
    }
  | {
      type: "BURY_CARDS";
      playerId: string;
      cardIds: string[];
    }
  | {
      type: "PLAY_CARDS";
      playerId: string;
      cardIds: string[];
    };
```

Return:

```ts
type CommandResult =
  | {
      ok: true;
      state: GameState;
      events: GameEvent[];
    }
  | {
      ok: false;
      error: RuleViolation;
    };
```

Use machine-readable error codes.

Examples:

```text
WRONG_PHASE
NOT_YOUR_TURN
CARD_NOT_IN_HAND
INVALID_TRUMP_DECLARATION
TRUMP_ALREADY_LOCKED
SINGLE_CANNOT_OVERRIDE_SINGLE
PAIR_REQUIRED_TO_OVERRIDE
PAIR_CANNOT_OVERRIDE_PAIR
JOKER_CANNOT_DECLARE
WRONG_CARD_COUNT
MUST_FOLLOW_SUIT
MUST_PLAY_PAIR
MUST_PLAY_TRACTOR
INVALID_TRACTOR
THROW_FAILED
MUST_BURY_EXACT_COUNT
```

---

# 38. Hidden information

Never send raw server state to clients.

Build:

```ts
getPlayerView(state, playerId): PlayerGameView
```

A player may see:

- their hand
- publicly played cards
- publicly revealed trump-declaration cards
- publicly revealed kitty cards during 翻底牌
- current trick
- opponent hand counts
- current trump
- current level rank
- team levels
- attacking/defending roles
- current attack score
- dealer
- public history
- match status

They must NOT see:

- opponents' hidden cards
- final buried kitty
- which opponent caused a failed throw
- hidden cards capable of defeating a throw
- RNG state
- future deck order

Write tests specifically for hidden-information leakage.

---

# 39. UI

Create a proper card-table interface.

Desktop is the priority.

## Layout

- player's hand at bottom
- partner opposite
- left opponent
- right opponent
- center trick area
- status bar with:
  - trump suit
  - level rank
  - defending team
  - attacking team
  - both team levels
  - attack score
  - dealer
  - current turn

## Own hand

Allow:

- click/tap selection
- cards lift when selected
- sorting by effective suit/rank
- selected-card count
- clear Play button
- clear invalid-play error

Do not require the frontend to know whether a play is legal. It may offer hints, but the server has final authority.

## Other players

Show only:

- card backs
- card count
- player name
- team relationship
- turn indicator

---

# 40. Trump declaration UI

When a player has a legal declaration available, show an action such as:

```text
亮主 — Hearts
```

or in two-deck mode:

```text
反主 — Clubs Pair
```

Require the player to confirm the actual card(s) being exposed.

Those declaration cards remain part of the player's hand after declaration.

They are merely publicly revealed.

Show the currently established trump and declaration strength.

---

# 41. 翻底牌 UI

If nobody declares during the deal, move to a dedicated public reveal phase.

Display a face-up row such as:

```text
K♥   8♣   Q♣
```

Reveal one at a time with a short animation.

After each non-level reveal, allow legal hand declarations.

If a level card appears:

```text
2♦
```

highlight it and announce:

```text
2♦ revealed — Diamonds is trump.
```

If the entire kitty is revealed without a level card, show suit counts and the tiebreak result.

Example:

```text
Hearts: 2
Clubs: 2
Diamonds: 1
Spades: 1

Tie resolved by latest revealed tied suit:
Clubs is trump.
```

---

# 42. Kitty bury UI

Only the dealer gets this interface.

Show:

```text
Select exactly 6 cards to bury
```

or:

```text
Select exactly 8 cards to bury
```

Display:

```text
4 / 6 selected
```

Do not allow confirmation until the exact amount is selected.

Other players see a waiting state.

---

# 43. Throw UI

Let players select multiple cards and attempt a throw.

On success:

```text
Throw accepted
```

On failure:

- automatically determine the weakest forced component;
- reject the larger attempted selection;
- either automatically select the forced component or clearly highlight it;
- require/perform that forced lead.

Display:

```text
Throw failed — weakest component must be played.
```

Do not explain which opponent could beat it.

---

# 44. Round scoring UI

At round end show:

```text
Attackers captured: 65
Final-trick kitty bonus: +20
Final attack score: 85

Threshold: 80
Levels gained: +1

Team B:
4 → 5

Next round:
Team B defends
Team A attacks

Next dealer: West
```

For one deck, display threshold `40`.

For two decks, display threshold `80`.

After a defender shutout, show the defending team's gain instead, e.g.
`Shutout! Defenders gain: +2` and `Team A: 6 → 8`.

If attackers win the final trick, reveal the final buried kitty visually and show:

```text
Kitty points: 10
×2
Kitty bonus: 20
```

---

# 45. Development mode

Before online multiplayer is complete, add development-only tools.

Support:

- instant four-player game
- deterministic shuffle seed
- fast deal
- bot control for 1–3 seats
- auto-play a legal move
- crafted test states
- skip animations
- force specific trump
- force specific hands
- jump directly to final trick
- one-deck/two-deck toggle

Bots do not need strategy.

They only need to produce legal actions.

Never expose debug controls in production.

---

# 46. Required unit tests

## Deck construction

One deck:

```text
54 unique cards
12 × 4 + 6 = 54
```

Two decks:

```text
108 physical cards
25 × 4 + 8 = 108
two copies of every printed card
unique physical IDs
```

---

## Point totals

```text
1 deck = 100 total points
2 decks = 200 total points
```

---

## Effective suits

Test:

- level cards leave their printed suits
- trump-suit level card gets special high position
- off-suit level cards become trump
- ordinary trump cards work
- jokers rank correctly

---

## Trump declaration

Test:

```text
single establishes trump
different single cannot override
pair overrides single in two-deck mode
pair cannot override pair
jokers cannot declare
no no-trump state exists
pairs cannot declare in one-deck mode
```

---

## Kitty trump reveal

Test:

- reveal proceeds one card at a time
- level card stops reveal
- level card's suit becomes trump
- player can declare during reveal
- pair may override single in two-deck mode
- full reveal counts suits
- jokers ignored in suit count
- unique highest suit wins
- tied highest suits use last-revealed tied suit

Explicit test:

```text
A♥
3♣
K♥
8♣
7♦
9♠

hearts = 2
clubs = 2

8♣ is the later tied-suit occurrence
→ clubs wins
```

---

## Pairs

Two-deck only:

```text
same printed card ×2 = pair
same rank / different suits != pair
different jokers != pair
```

---

## Tractors

Two-deck only.

Test level-rank gaps.

When 7 is level:

```text
8♥8♥ + 6♥6♥ = tractor
```

Test trump tractors.

Test equal-strength off-suit level cards do not incorrectly become adjacent.

---

## Following

Test:

- cannot discard while retaining led effective suit
- must exhaust suit when short
- pair obligations
- tractor obligations
- legal ruffing
- illegal malformed ruffing
- one-deck mode never invokes pair/tractor obligations

---

## Throw tests

One deck:

- valid top-card throw succeeds
- throw fails if one selected card can be beaten
- failure forces weakest relevant card
- server does not leak beating card

Two decks:

- safe combination succeeds
- beatable single causes failure
- beatable pair causes failure
- beatable tractor causes failure
- failed throw chooses weakest component
- pair is not split during failed-throw resolution
- tractor is not split during failed-throw resolution
- no hidden opponent information leaks

---

## Final trick / kitty

Test:

```text
defenders win last trick
→ kitty bonus = 0
```

and:

```text
attackers win last trick
→ kitty points ×2
```

Test that:

```text
single / pair / tractor / throw
```

do NOT alter the multiplier.

Always `×2`.

---

## Scoring

### One deck

Test:

```text
35 → +0
40 → +1
75 → +1
80 → +2
115 → +2
120 → +3
```

### Two decks

Test:

```text
75 → +0
80 → +1
155 → +1
160 → +2
235 → +2
240 → +3
```

Test:

```ts
levelsAdvanced === Math.floor(score / baseScore)
```

Test the defender shutout:

```text
one deck:  0 → defenders +2, 5 → +0
two decks: 40 → defenders +2, 45 → +0
judged after the doubled kitty
a shutout past Ace wins the match
```

---

## Role switch

After every round:

```text
old attackers → new defenders
old defenders → new attackers
```

Test this both when attackers:

- fail the threshold
- hit the threshold
- skip a level

---

## Match victory

Test advancement:

```text
K + 1 → A
A + 1 → win
Q + 2 → win
```

---

## Privacy

Assert that a player's network projection never contains:

- opponent hand identities
- buried kitty cards
- future deck order
- throw-validation hidden cards

---

# 47. Realtime multiplayer

After the engine and local UI are reliable, connect the game through Socket.IO.

The server owns:

- rooms
- seats
- deck
- shuffle
- turn order
- trump declarations
- kitty reveal
- hidden kitty
- rule validation
- scoring
- match state

Clients send actions only.

Use monotonically increasing game-state revisions.

Reject stale actions.

Support reconnecting clients.

---

# 48. Room codes — implement LAST

Once everything above works, add room creation and joining.

Landing screen:

```text
Create Room
Join Room
```

## Create

Player enters a display name.

Generate a 6-character uppercase code from an unambiguous alphabet.

Avoid ambiguous characters such as:

```text
O / 0
I / 1
```

Example:

```text
7KF3XP
```

Room codes are case-insensitive.

---

# 49. Lobby

Show:

- room code
- Copy Code button
- four seats
- player names
- host indicator
- game mode selector:
  - 1 deck
  - 2 decks
- Start Game button

Only host chooses game mode.

Lock mode once the match begins.

Start is enabled only when exactly four players are seated.

---

# 50. Joining

Require:

```text
display name
room code
```

Validate:

- room exists
- room has space
- game has not become unavailable
- name is valid

Assign next available seat.

No accounts required.

---

# 51. Reconnection

Issue a private reconnect token.

Store it in browser local storage.

On temporary disconnect:

- preserve seat
- preserve team
- preserve hand
- allow reconnect token to reclaim seat
- send a fresh private state projection

Room code is not a reconnect credential.

---

# 52. Host behavior

For v1:

- host starts match
- if host disconnects, transfer host to another connected player
- no moderation system necessary

Delete abandoned rooms after an inactivity timeout.

Do not build:

- matchmaking
- public room browsing
- chat
- user accounts
- ranking
- persistent statistics

unless the repository already has those features.

---

# 53. Accessibility and responsive design

Desktop first, but usable on smaller screens.

Support:

- mouse
- touch
- keyboard card selection where practical
- visible focus states
- good contrast
- readable suit/rank indicators

On mobile/tablet:

- horizontally scroll/fan the player's hand
- compact opponents
- keep action buttons accessible
- keep status visible

Do not prioritize elaborate 3D graphics.

Prioritize:

- legibility
- card selection
- animations
- clear turn state
- rule feedback

---

# 54. Architecture requirements

Do not put game rules inside React components.

Do not let the client calculate authoritative legality.

Centralize:

```text
card ranking
effective suits
pairs
tractors
throw parsing
throw validation
following constraints
winner resolution
point calculation
kitty scoring
level advancement
role switching
```

Prefer pure functions.

Use strict TypeScript.

Avoid `any`.

Use discriminated unions.

Document non-obvious rules.

---

# 55. Important house rules summary

These are intentional and must not be “corrected” to another Sheng Ji variant:

```text
NO 无主.

Jokers never declare or change trump.

Single level card may establish trump.

Another single cannot override it.

In two-deck mode:
pair of identical level cards may override a single.

Pair may NOT override another pair.

If nobody declares:
reveal kitty cards publicly one by one.

If a level card appears:
its suit becomes trump.

Players may declare from hand while kitty is being revealed.

If entire kitty has no level card:
suit appearing most often becomes trump.

Suit-count tie:
last-revealed occurrence among tied suits wins.

1-deck mode:
54 cards
12/player
6 kitty
40-point scoring unit
no pairs
no tractors

2-deck mode:
108 cards
25/player
8 kitty
80-point scoring unit
pairs and tractors enabled

Failed throw:
force weakest component.

Attackers win final trick:
kitty point cards are always ×2.

No pair/tractor-specific kitty multiplier.

Scoring:
attackers gain floor(score / baseScore) levels.

Defender shutout:
1-deck: attackers score 0 → defenders gain 2 levels.
2-deck: attackers score 40 or less → defenders gain 2 levels.
Otherwise defenders do NOT gain levels.

After every round:
attackers become defenders.
defenders become attackers.

Next defender's current team level becomes the new level rank.
```

---

# 56. Suggested implementation order

## Milestone 1
Core card/domain types.

## Milestone 2
One-deck game without throws.

Get:

- deal
- trump
- following
- tricks
- points
- kitty
- scoring
- role switching

fully working.

## Milestone 3
One-deck 甩牌.

Because throws are much simpler without duplicate cards, use this to validate the throw architecture.

## Milestone 4
Two-deck pairs and tractors.

## Milestone 5
Two-deck structural following.

## Milestone 6
Two-deck complex throws.

## Milestone 7
Extensive engine tests.

## Milestone 8
React card-table UI.

## Milestone 9
Authoritative Socket.IO server.

## Milestone 10
Four-browser Playwright testing.

## Milestone 11
Room-code create/join/reconnect system.

## Milestone 12
Polish and README.

Do not start with room infrastructure.

The game engine is the difficult part.

---

# 57. README

Document:

- installation
- development commands
- tests
- Playwright
- architecture
- one-deck rules
- two-deck rules
- 亮主
- 反主
- 翻底牌
- 扣底
- 抠底
- 甩牌
- scoring
- role switching
- explicit house-rule choices
- room flow
- known limitations

Use both English and Chinese terminology where useful so future maintainers can map code concepts to the actual game.

Examples:

```text
trump declaration / 亮主
trump override / 反主
kitty / 底牌
bury kitty / 扣底
capture kitty / 抠底
throw / 甩牌
level card / 级牌
attacking/scoring team / 抓分方
```

---

# 58. Definition of done

The project is complete when:

- four players can play in separate browsers;
- host can choose 1-deck or 2-deck mode;
- deck sizes are correct;
- dealing is correct;
- trump declaration works;
- pair-over-single 反主 works in two-deck mode;
- pair-over-pair is rejected;
- jokers cannot declare;
- no-trump cannot occur;
- no-declaration kitty reveal works;
- players can declare during kitty reveal;
- suit-frequency fallback works;
- last-revealed tie-break works;
- dealer can privately rebury the correct number of cards;
- one-deck single-card play works;
- one-deck throws work;
- two-deck pairs work;
- two-deck tractors work;
- structural following works;
- failed throws force the weakest component;
- attack points are correct;
- final-trick kitty points are doubled exactly once;
- level advancement follows `floor(score / baseScore)`;
- a defender shutout (0 with one deck, ≤ 40 with two) gives the defenders +2;
- roles switch after every round;
- advancing past Ace wins;
- hidden information never leaks;
- reconnect restores the player's correct hand;
- room codes work;
- unit tests pass;
- Playwright tests pass;
- a full match can be played without manual state editing.

Start by inspecting the existing repository.

Then implement Milestone 1 and continue through the milestones.

Do not merely return a plan. Create the files, implement the game, run tests, fix failures, and continue until the application is functional or a genuine external dependency prevents progress.
