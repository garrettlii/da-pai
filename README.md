# [升级 Sheng Ji and 拱猪 Gong Zhu — four-player web games](https://sheng-ji.onrender.com/)

A real-time, four-player 升级 / Sheng Ji ("Tractor"-family) card game for the
browser, with **1-deck** and **2-deck** modes and a specific set of house rules.
[`GAMERULES.md`](GAMERULES.md) is the authoritative rule specification; this README
summarizes it and records every interpretation the implementation had to make.

The same rooms also play **拱猪 Gong Zhu** ("catch the pig"): four individual players, one
deck, lowest running total wins. The host picks the game in the lobby.
[`GONGZHU.md`](GONGZHU.md) is its rule specification.

- TypeScript throughout (strict, no `any` in game code)
- Pure, framework-free rules engine with exhaustive tests
- Authoritative Fastify + Socket.IO server: clients send intentions only
- React 19 + Vite + Tailwind table UI (desktop first, usable on phones)
- Room codes, reconnect tokens, host transfer
- Tutorial mode: a coached one-deck game against three bots
- Playwright tests that drive four separate browsers through full rounds

---

## Installation

Requirements: **Node.js 20+** (22 recommended). pnpm is used through Corepack, and the
`packageManager` field pins its version.

```bash
corepack enable          # once per machine (or prefix commands with `corepack`)
pnpm install
pnpm e2e:install         # downloads Chromium for Playwright (only needed for E2E tests)
```

## Development commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs the game server (port 3001) and the Vite client (port 5173) together. Open <http://localhost:5173>. |
| `pnpm dev:debug` | Same, but the server enables development tools and fast pacing (see [Debug tools](#debug-tools-development-only)). |
| `pnpm dev:server` / `pnpm dev:web` | Runs one side only. The Vite dev server proxies `/socket.io` to `SHENGJI_SERVER_URL` (default `http://localhost:3001`). |
| `pnpm build` | Type-checks everything, builds the client into `apps/web/dist`, and bundles the server into `apps/server/dist`. |
| `pnpm start` | Production server (`NODE_ENV=production`). It serves the built client and the Socket.IO endpoint on one port. |
| `pnpm typecheck` | `tsc --noEmit` in every package. |
| `pnpm test` | Every unit/integration test suite (Vitest). |
| `pnpm e2e` | Four-browser Playwright tests. They start their own server and client on ports 3199/5199. |

To play with friends on a LAN, run `pnpm build && pnpm start` and share
`http://<your-ip>:3001`.

Server environment variables:

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` / `HOST` | `3001` / `0.0.0.0` | Listen address. |
| `ROOM_IDLE_TIMEOUT_MS` | 30 min | Rooms with no connected human for this long are deleted. |
| `LOBBY_GRACE_MS` | 60 s | Before a match starts, a disconnected player's seat is freed after this long. |
| `STATIC_DIR` | `apps/web/dist` | Built client to serve. |
| `SHENGJI_DEBUG=1` | off | Development tools. **Ignored when `NODE_ENV=production`.** |
| `SHENGJI_FAST=1` | off | Faster deal, reveal, and bot pacing (only together with debug). |
| `SHENGJI_QUIET=1` | off | Disables request logging. |

## Tests

```bash
pnpm test        # engine (199) + shared (30) + server (23) + web (4) tests
pnpm e2e         # Playwright, four browsers (plus a tutorial run)
```

- **`packages/game-engine/test`** covers the following:
  - deck construction, point totals, effective suits, and ranking;
  - declarations (single, pair 反主, pair-over-pair rejected, jokers rejected) and the kitty reveal (level card, suit frequency, last-revealed tie-break);
  - stealing the first deal (抢庄): the declarer takes the deal, a pair override takes it over, a redeal when nobody declares, and normal rotation from round 2;
  - revolting (造反): who may revolt and when, the kitty counting for the dealer, and each team declaring its own level;
  - pairs and tractors (including level-card and joker edge cases) and structural following;
  - one- and two-deck throws, including weakest-component failure;
  - final-trick ×2 kitty scoring, the advancement ladder, role transitions, dealer rotation, and defending Ace;
  - privacy of `getPlayerView`;
  - Gong Zhu: every scoring combination, following suit, who leads, running totals, hidden hands, and complete bot rounds;
  - complete bot-vs-bot matches with invariant checks.

  Fuzz tests cross-check the follow-structure DP against brute force, and the hint generator against the validator.
- **`packages/shared/test`** covers the `GameTable` orchestrator (timers, bots, readiness, stale revisions), the Gong Zhu table, room-code and name validation, protocol input validation, and the tutorial deck.
- **`apps/server/test`** has two parts:
  - Unit tests for `RoomManager`: lobby grace period, idle deletion, host transfer, play-again, tutorial rooms, and choosing Gong Zhu.
  - Socket.IO integration tests with real clients. They cover:
    - create/join validation and case-insensitive codes;
    - host-only mode and start, and the mode locking once the match begins;
    - a full round played by four sockets, each acting only on its own projection;
    - a check that no hidden card ever reaches the wrong socket;
    - rejection of stale actions, system commands, and seat spoofing;
    - token reconnection;
    - debug tools being refused when disabled.
- **`apps/web/test`** checks the tutorial coach: every seat gets a readable tip in every phase of real bot-played rounds. It also checks that a card played last round shows again when it is dealt again in Gong Zhu.

## Playwright

`playwright.config.ts` boots a debug server (`SHENGJI_DEBUG=1 SHENGJI_FAST=1`) and a Vite
client on dedicated ports, then `e2e/multiplayer.spec.ts` opens **four separate browser
contexts** (separate localStorage, so four distinct players):

1. **One-deck round**:
   - Create the room, then join with a lower-case code.
   - Check that only the host can change the mode and that Start stays disabled until four players are seated.
   - Check that each browser holds a distinct, private 12-card hand.
   - Play the full round by clicking cards in the UI. Partway through, one player's tab is closed and reopened; it must reclaim the same seat and hand through the stored token, and the others must see the player go offline and come back.
   - Check that every browser shows the same round summary, then continue to round 2 and check that the roles and dealer match the summary.
2. **Two-deck round**: a player declares trump (亮主) through the declaration UI, and the others see the same trump. Only the dealer sees the 8 buried cards. The round is played to the summary.

`e2e/tutorial.spec.ts` plays the tutorial in one browser:
- It takes the deal with one click and buries the coach's suggestion with Enter.
- An illegal lead must be rejected: the cards shake, gray out, and stay selected.
- It plays a suggested move with Enter, finishes the round, and exits.

`e2e/gongzhu.spec.ts` plays Gong Zhu (`pnpm e2e -g "Gong Zhu"` runs only the Gong Zhu tests):
- **Four phones** play a full round by touch: tapping, flicking, and the Play button. An illegal tap is refused with the reason, one phone reconnects mid-round, every phone shows scores that match the cards taken, and whoever took the pig leads round 2.
- **On desktop**, the host ends the game after a round, everyone returns to the lobby, and the same room starts Sheng Ji.

`e2e/lobby-seats.spec.ts` covers choosing seats, adding bots, and rejoining by name, once for each game.

Players act through the real UI (selecting cards, then Enter or Bury/Pass/Continue). To choose
*which* cards to click, each page reads its own `PlayerGameView`, which only development
builds expose as `window.__SHENGJI_VIEW__`, and applies the engine's simple bot policy. The
server stays the judge: every action must be accepted, and the test fails on any rule error.

## Architecture

```
packages/game-engine   Pure rules engine. No React, Socket.IO, DOM, or timers.
                       Gong Zhu lives in src/gongzhu, exported as @shengji/game-engine/gongzhu.
packages/shared        GameTable orchestrator (timers, bots, readiness), protocol types,
                       intent validation, room codes. Shared by server and the dev client.
apps/server            Fastify + Socket.IO. RoomManager (rooms, seats, tokens, host) and
                       per-player projections.
apps/web               React UI. Online flow (landing → lobby → table) plus a dev-only
                       in-browser bot table.
e2e                    Playwright four-browser tests.
```

**Engine (`packages/game-engine`).**
- **Model:** a command-driven pure reducer, `applyCommand(state, command, { rng?, deck? })`. It returns `{ ok, state, events }` or a typed rule violation.
- **State machine:** `DEALING_AND_DECLARING → (KITTY_TRUMP_REVEAL) → (TRUMP_FINALIZATION) → DEALER_BURY → PLAYING → ROUND_SCORING → … → MATCH_COMPLETE`.
- **Centralized rules:** each lives in one place:

  | Concern | Module |
  | --- | --- |
  | card ranking, effective suits | `ranking.ts` |
  | pairs, tractors, decomposition, structure profiles | `structure.ts` |
  | lead analysis, following, trick winner | `trick.ts` |
  | throw validation, failed-throw policy (`resolveFailedThrow`) | `throws.ts` |
  | kitty scoring, advancement, dealer rotation | `scoring.ts` |
  | declarations | `declaration.ts` |
  | kitty suit frequency | `kitty.ts` |
  | house-rule switches (`RuleSet`) | `rules.ts` |

- **Randomness** is injected through an `Rng` interface. Tests use a seeded generator; the server uses `crypto.randomInt`.

**Hidden information.** `getPlayerView(state, seat)` is the only way state leaves the
server. A player receives:
- their own hand;
- the other hands as **counts only**;
- public history: declarations, revealed kitty cards, and played cards;
- the buried kitty only if they are the dealer, and only after burying.

The deck order, other hands, the buried kitty, and the reason a throw failed are never
sent. Events are public by construction (`CARD_DEALT` carries only the seat). The kitty is
revealed in the round result only when 抠底 applies.

**Server authority.**
- Clients emit `game:intent` with `{ intent, revision }`.
- `parseTableIntent` whitelists the four player intents plus ready. System commands such as `DEAL_ALL` are rejected, and the seat always comes from the connection, never from the payload.
- Turn-based actions (`PLAY_CARDS`, `BURY_CARDS`) must carry the current revision; stale actions and double submits are rejected with `STALE_REVISION`. Declarations deliberately race the dealing timer, so the engine validates them alone.
- Every state change increments the revision.
- The client never decides legality. It only shows advisory hints (using the same engine functions) before sending.

## Rules summary

Four players in fixed partnerships: **North + South (Team A)** vs **West + East (Team B)**.
Play is counter-clockwise (N → W → S → E). Point cards: 5 = 5, 10 = 10, K = 10.

| | 1 deck | 2 decks |
| --- | --- | --- |
| Cards | 54 | 108 |
| Hand / kitty | 12 each, 6 kitty | 25 each, 8 kitty |
| Total points | 100 | 200 |
| Scoring unit (base) | 40 | 80 |
| Pairs / tractors | none | yes |
| Pair 反主 over a single | no | yes |

Both teams start at level 2. The **defending team's level** is the level rank (级牌) of the
round. All level cards and both jokers are trump.
- **Trump order:** big joker > small joker > level card of the trump suit > the other level cards (equal to one another) > A … 2 of the trump suit.
- **Off-suit level cards** leave their printed suit: 7♥ is trump, not a heart.

**亮主, trump declaration.** At any time during dealing, a player may reveal one level
card. Its suit becomes trump. A different single can never override it. **Jokers never
declare, and there is no 无主 (no-trump).**

**抢庄, stealing the first deal (first round only).** At the start of the match both teams are
at level 2 and nobody is dealer yet. Everyone races to show a 2:
- Whoever's declaration sets trump becomes the dealer. They take the kitty, bury, and lead the first trick, and their partner defends with them.
- In 2 decks, a pair 反主 by another player takes trump **and** the deal. Upgrading your own single into a pair keeps it.
- If dealing ends with no declaration, there is a short last call. If nobody declares then, the cards are shuffled and dealt again. There is no 翻底牌 in the first round.
- From round 2 on, the dealer rotates as described under role switching.

**造反, revolting.** From the end of dealing until the dealer buries, a player holding no points
(1 deck) or at most 15 (2 decks) may press **Revolt**:
- Everything is reshuffled and redealt, and the deal is up for grabs again as in 抢庄.
- Each team shows **its own** level card: at 7 against 2, one team races to show a 7 and the other a 2. The declaration that sets trump also decides the dealer, the defending team, and the level.
- The dealer's hand counts the kitty once they pick it up. The others may still revolt while the dealer is burying.
- If nobody declares, there is a last call and another redeal.

**反主, trump override (2 decks only).**
- Two identical level cards from one player's own hand override a single.
- A pair can never be overridden.
- Players may upgrade their own earlier single into a pair.
- After dealing ends with an unlocked single, a short window lets anyone override with a pair or pass.

**翻底牌, kitty reveal (round 2 onward).** If nobody declares by the end of dealing, the kitty
is revealed face up one card at a time:
- The first level card revealed sets its suit as trump.
- Players may still declare from their hands during the reveal, which stops it. In 2 decks a single declared here still gets the pair-override window.
- If the whole kitty has no level card, the **most frequent suit** wins (jokers don't count). A tie goes to the tied suit whose latest card was revealed last.

**扣底, burying.** The dealer picks up the kitty and privately buries exactly 6 (1 deck) or
8 (2 decks) cards. Revealed kitty cards stay in the public history, but what is buried is
secret.

**Trick play.**
- The leader plays a single, a pair, a tractor (拖拉机: consecutive pairs, adjacent by effective rank), or a throw. Pairs and tractors exist in 2 decks only.
- Followers must follow the effective suit while they can. In 2 decks they must also match as much of the lead's structure as their hand allows: tractors, then pairs.
- A player void in the led suit may ruff with trump. A trump play only wins if it matches the full shape of the lead.
- Highest card or structure wins; ties go to the earlier play.

**甩牌, throws.** In either mode, the leader may play several components of one effective suit
at once. Two-deck throws are decomposed into longest tractors, then pairs, then singles. The
server checks every opponent's hidden hand:
- **If no opponent can beat any component** with the same type in the same suit, the throw stands.
- **Otherwise it fails.** The player must lead the **weakest failed component**, never a split pair or tractor. The UI only says "Throw failed — weakest component must be played", and nothing reveals who could beat it.

**Scoring.**
- Only the attacking team (抓分方) scores, by winning tricks that contain points.
- **抠底, capturing the kitty:** if the attackers win the **final trick**, the buried kitty's points count **×2**. There are no pair or tractor multipliers. If the defenders win the final trick, the kitty scores 0.
- **Advancement** (base = 40 one deck, 80 two decks), on the final attack score:

  | One deck | Two decks | Result |
  |---|---|---|
  | 0 | 0 | defenders +2 (one deck) / +3 (two decks), keep defending |
  | 5–35 | 5–35 | defenders +1 / +2, keep defending |
  | — | 40–75 | defenders +1, keep defending |
  | 40–75 | 80–155 | attackers take over the defense, no level change |
  | each further 40 | each further 80 | attackers +1 more |

**Roles and dealer.** Defenders keep defending until the attackers reach the base. If the
defenders hold, the deal passes to the dealer's partner, `(dealer + 2) % 4`. If the attackers
take over, it moves to the next seat, `(dealer + 1) % 4`, on the new defending team.
**Levels cap at Ace.** A team wins the match only by holding the defense while at Ace.

### Terminology

| English (code) | 中文 |
| --- | --- |
| defending team (`defendingTeam`) | 庄家方 |
| attacking / scoring team (`attackingTeam`) | 抓分方 |
| dealer | 庄 |
| stealing the deal (`dealerByDeclaration`) | 抢庄 |
| revolt (`REVOLT`) | 造反 |
| trump | 主 |
| level card (`isLevelCard`) | 级牌 |
| playing level X (`levelRank`) | 打 X |
| trump declaration (`DECLARE_TRUMP`, single) | 亮主 |
| trump override (pair declaration) | 反主 |
| kitty (`kitty`, `buried`) | 底牌 |
| kitty reveal (`KITTY_TRUMP_REVEAL`) | 翻底牌 |
| bury kitty (`BURY_CARDS`) | 扣底 |
| capture kitty (final-trick ×2) | 抠底 |
| throw (`analyzeLead` kind `"throw"`) | 甩牌 |
| tractor | 拖拉机 |
| no-trump (not supported) | 无主 |

## House-rule choices and interpretations

These follow `GAMERULES.md`. Where it was silent or ambiguous, the choice is listed here.

1. **Winning at Ace.** Advancement caps at A (`advanceLevel` in `levels.ts`). Only defenders who hold while at A win the match (`endRound` in `game.ts`); extra levels past A are discarded, and attackers who take over at A must then defend it.
2. **Dealing and leading.**
   - Cards are dealt one at a time, counter-clockwise, **starting with the dealer**, and the last 6 or 8 cards form the kitty. The dealer leads the first trick.
   - In the first round (抢庄) dealing starts at North, and taking the deal does not change who receives the remaining cards.
   - The 抢庄 rule was added by the project owner (GAMERULES.md §34): the declarer takes the deal, a pair override takes it over, and nobody declaring means a redeal.
   - The last call after dealing uses the same window as the pair override (6 s by default; it ends early if all four pass).
3. **A level card revealed from the kitty locks trump immediately.** No hand declaration or override follows.
4. **Pair-override window.** After dealing (or a single declared during 翻底牌) in 2 decks, everyone may override with a pair or pass. The window closes when all four pass or after a timeout (6 s by default). Passing is not binding: a player who passed may still override until the window closes.
5. **Failed throws.**
   - Only the components that some opponent can beat are "failed". The forced lead is the weakest of those, by top effective strength, with the smaller component first on ties.
   - The attempted cards are shown publicly, as at a real table, and the forced cards are highlighted.
   - The policy is isolated in `resolveFailedThrow`.
6. **Trick comparison.**
   - Only an all-lead-suit or all-trump play that fully matches the lead's shape can win.
   - Plays compare by their primary component (the longest tractor, otherwise the highest pair, otherwise the highest single).
   - A throw can only be beaten by a full-shape trump ruff of a non-trump throw.
7. **Off-suit level cards are equal.** They therefore never form a pair with each other and are never adjacent in a tractor. The trump-suit level card is adjacent to the off-suit level cards and to the trump Ace. The small joker is adjacent to the trump-suit level card.
8. **Disconnected players count as ready** for the next round; their turns still wait for them.
9. **造反 pacing and bots.** A bot dealer waits 4 s before burying so players have time to revolt; a human dealer may bury as soon as they like. After a revolt, dealing starts at the same seat as before. Bots revolt only when attacking, and never in the tutorial.

## Room flow

1. **Landing.** Enter a display name (1–20 characters), then **Create Room** or **Join Room** with a code.
2. **Codes.** Room codes are 6 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, with no O/0 or I/1/L, and are case-insensitive.
3. **Lobby.**
   - Shows the code with **Copy Code**, the four seats in compass layout (names, Host / You / offline markers), and the mode selector (1 deck / 2 decks).
   - Only the host can change the mode or start. **Start Game** is enabled only with exactly four seated players.
   - The mode locks when the match begins.
4. **Joining** takes the next free seat. It fails if the room doesn't exist, is full, or has already started (`ROOM_UNAVAILABLE`).
5. **Reconnection.**
   - On joining, the server issues a private 192-bit token, stored in `localStorage` and mirrored in `sessionStorage` so several tabs in one browser each keep their own seat.
   - After a refresh or a dropped connection, the client presents the token and receives a fresh private projection for the same seat, team, and hand.
   - The room code alone can never reclaim a seat.
6. **Host transfer.** If the host disconnects, host passes to another connected player.
7. **Cleanup.** Lobby seats of disconnected players are freed after a grace period. Rooms with no connected human are deleted after the idle timeout.
8. **Match end.** After the match is won, the host can choose **Play again**. Everyone returns to the lobby with the same seats, and the mode can be changed.
9. **Tutorial.** **Learn to play** on the landing page (no name needed) starts a private one-deck game against three server bots (`room:tutorial`). Nobody else can join it, and leaving deletes it.
   - The player is dealt a 2 as their third card, and the bots don't race for the deal (they still declare at the last call), so the player can practise 抢庄.
   - Dealing and bot moves are slower than normal.
   - A coach panel (sidebar on wide screens, strip on narrow ones) explains the current phase and what to do next. Its tips are computed from the player's own view only.
   - **Suggest a move** selects the bots' choice of cards for the player's bury or play; the player still submits it.

## Table controls

- Click or tap cards to select them. **Enter** plays the selection, or buries it when the dealer has exactly the kitty size selected. The Play/Bury buttons do the same.
- With a card focused, Left/Right arrows move between cards and Space toggles the focused card.
- If the server rejects a play, the cards shake and turn gray for a second and stay selected, and the reason is shown above the hand.
- Declaring (亮主 / 反主 / taking the deal) is a single click with no confirmation step, since the first-round race rewards speed.
- Cards are dealt one every 120 ms (150 ms in the tutorial).

## Debug tools (development only)

Never available in production. The server ignores `SHENGJI_DEBUG` when `NODE_ENV=production`,
and the client strips the UI from production builds.

- **Local bot table** ("Play locally vs bots (dev)" on the landing page, dev builds only): runs the authoritative `GameTable` in the browser. It offers:
  - deterministic seed, 1-/2-deck toggle, and normal/fast/instant pacing;
  - bot control for any seats and switching which seat you control;
  - auto-play a legal move and jump to the final trick;
  - deal with a forced trump suit and level, or load hand-specified scenarios (`7H 10S AD SJ BJ`, and `7H#1` for the second copy).
- **Server debug mode** (`pnpm dev:debug`): adds "Fill empty seats with bots" in the lobby, plus "Auto-play my move" and "Jump to final trick" at the table.

## Known limitations

- Rooms live in server memory; restarting the server ends all games. There are no accounts, persistence, chat, or matchmaking (out of scope by design).
- One server process only; there is no horizontal scaling or sticky-session setup.
- A player who leaves mid-match keeps their seat (reserved for reconnection). There is no bot takeover or seat replacement, so the others wait for their turn.
- Bots in the debug tools and the tutorial play legal but naive moves (no strategy), and the tutorial's **Suggest a move** uses the same policy.
- The pair-override window uses a fixed timeout rather than an explicit everyone-passed requirement when players are idle.
- Playwright covers Chromium only.
