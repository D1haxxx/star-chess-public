# Star Chess

A school project: chess with online Quick Play, pass and play, clocks, premoves, game review and a play-money star pot.

**Play money only.** Stars cannot be bought, sold or exchanged for anything. The game takes no payments and pays nothing out.

## Play

Double-click **Start Star Chess.command** (needs Node.js 22.13 or newer). It opens http://localhost:8787.

If macOS blocks it: System Settings > Privacy & Security > Open Anyway.

**Try Quick Play alone:** open the game in your normal window and in a private window, then press Play > Quick Play in both. Two normal tabs share one account, so they cannot play each other.

**From a phone on the same Wi-Fi:** run `HOST=0.0.0.0 npm start` and open `http://<your-mac-ip>:8787`. Only do this on a network you trust.

**Without a server:** open `star-chess-play.html`. Pass and play only; no engine, so the win percentage just counts material.

## Commands

    npm install
    npm run build && npm start   # the game and server on :8787
    npm run server & npm run dev # development with hot reload
    npm test                     # rules, matchmaking, stars, Elo, restart recovery
    npm run standalone           # rebuild star-chess-play.html

## Rules of this build

- Quick Play pairs players with the same time control whose ratings differ by at most 100. Everyone starts at 1200.
- The server validates every move and runs the clocks. Clocks start after both first moves; a game without them is aborted after 30 seconds.
- Each half-move puts `STAR_STEP` (0.25) more stars into the pot than the one before: 0.25, 0.50, 0.75, ... (kept exactly, as quarter stars).
- The winner takes the pot. The game keeps `CUT_PERCENT` (5) of it, rounded to the nearest whole star, at least 1, and never more than the loser put in. In a draw each side gets its own stars back less 5%. An aborted game returns everything.
- A player who cannot cover their next move has one minute to top up for free, or loses. Their clock stops for that minute, up to 3 times a game. Nobody can lose more than they have. Starting an online match takes 1 star.
- Top up is a free demo. Cash out is a demo too: whole stars move to a demo wallet with a reference such as DEMO-1001 and a history. Nothing is paid, and no card, bank or wallet details are asked for.
- Unfinished online games survive a server restart. Games are stored in `data/star-chess.db`.

- Both players see the same live win percentage (Stockfish, on the server). Suggested moves are never shown during an online game.

## Settings (server environment only)

| Variable | What it does |
|---|---|
| `BOT_TOKEN` | Your bot's token. Never put it in code or chat. |
| `PUBLIC_URL` | The game's https address, for the Play button the bot sends. |
| `UNLIMITED` | Who may use the hidden command: `off`, `everyone`, or Telegram user ids separated by commas. Default: only `OWNER_ID` once `BOT_TOKEN` is set, else `everyone`. |
| `OWNER_ID` | Your Telegram ID (shown in Profile inside Telegram). Shows you the private owner card with the simulated cut. |
| `CUT_PERCENT` | The game's simulated share of the pot in percent. 0 turns it off. |
| `STAR_STEP` | How much more each half-move adds to the pot (0.25). |
| `NEW_ACCOUNTS_PER_HOUR` | New guest accounts allowed per network address (20). Set `TRUST_PROXY=1` only behind your own proxy. |
| `DATA_DIR` | Folder for the database. On a host this must be a persistent disk. |

The hidden command is `/unlimited`: type it as the display name in Profile, or send it to the bot. Again turns it off.

## Not done yet

- **Not on the internet.** To play people elsewhere it needs hosting with HTTPS and WebSockets.
- **Telegram is untested.** Sign-in and the bot were tested against a stand-in, never inside real Telegram.
- **Anonymous accounts** live in the browser. Clearing site data makes a new one, so ratings are easy to reset.
- No intro animation.

## Layout

`shared/` rules used by both sides, `server/` matchmaking and storage, `src/` the interface, `test/` tests.
