# Put Chessbuck on your Coolify server

Play dollars are not real money. Takes three places: GitHub, Coolify and Telegram.

**Never send your bot token or any password to ChatGPT or anyone else.** You type the token only into Coolify.

## Already running? Update it like this
1. Unzip the new `star-chess-coolify.zip` and open the `star-chess-coolify` folder.
2. On github.com open your repository, press **Add file** > **Upload files**, select everything inside the folder, drag it onto the page, then press **Commit changes**. Files with the same name are replaced.
3. In Coolify open the app and press **Redeploy**. Wait until it says healthy.
4. Open `https://chess.d1ha.com/status`. It says in plain words whether the bot is connected.

Players, balances and games are kept. Do not delete the app or its volume.

## Before you start
- `chess.d1ha.com` must point to your server (an "A record" with the server's IP address, set where you bought the domain).
- You need a free GitHub account. Coolify reads the game from there.

## 1. Put the files on GitHub
1. Unzip `star-chess-coolify.zip`. You get a folder called `star-chess-coolify`.
2. On github.com press **+** > **New repository**. Name it `star-chess`, choose **Public**, press **Create repository**.
   Public means anyone can read the game's code. There are no passwords or tokens in it.
3. Press **uploading an existing file**.
4. Open the `star-chess-coolify` folder, select everything inside it, and drag it onto the page. Wait for all files, then press **Commit changes**.

You should see `docker-compose.yaml` on the first page of the repository, not inside another folder.

## 2. Make the bot
In Telegram, open **@BotFather**, send `/newbot` and follow the questions. Keep the token to yourself.

## 3. Add it in Coolify
1. Open a project (a new one keeps Chessbuck separate) and press **+ New** > **Public Repository**.
2. Paste the repository address and press **Check Repository**.
3. Set **Build strategy** (older versions say **Build Pack**) to **Docker Compose**, then continue.
4. Under **Environment Variables**, fill in `BOT_TOKEN`. Leave `OWNER_ID` empty for now.
5. Under **Domains**, add a domain for the service `game`: `https://chess.d1ha.com`, with port `8787`.
   If there is only one text box, type `https://chess.d1ha.com:8787`. Players still use the normal address, without the number.
6. Press **Deploy** and wait until it says the app is running and healthy.

Do not add port mappings, and do not turn Coolify's proxy off.

## 4. Check Telegram
You do not have to set anything up in BotFather. When the server starts, it adds the **Play** button, the `/start` and `/terms` commands and the bot's short description by itself.

Open `https://chess.d1ha.com/status`:

| It says | What to do |
|---|---|
| Bot connected as @name | Open that bot in Telegram, press **Start**, then **Play**. |
| The token is wrong | Copy the token again from @BotFather into `BOT_TOKEN`, then **Redeploy**. |
| Another program is using this bot | Stop the other program or older copy, or make a new token in @BotFather and use that. |
| Can't reach Telegram | Your server cannot connect to api.telegram.org. It keeps trying. |

Your name and photo show only when the game is opened from the bot, not in a normal browser.

## 5. The owner
The owner is the Telegram account **@D1haxxx**. Press **Start** in your bot from that account once. Nothing to set in Coolify.

## 6. Keep the game private (optional)
In Coolify, under **Environment Variables**:
- `PRIVATE` = `on`. Only you (the owner) can get in. Everyone else sees "This game is private".
- `ALLOWED_IDS` = the Telegram IDs of friends, separated by commas. They send `/id` to the bot to find theirs. Online play needs two people, so add at least one friend to play online.

Press **Redeploy**. To open the game to everyone again, empty `PRIVATE` and **Redeploy**.

## Welcome checks (off until you turn them on)
Gifts, gift checks and welcome checks are switched off. Setting `GIFTS` to `on` in the environment brings them back.

## Promo codes (only you can make them)
On your **Profile** page fill in **New promo code**, or send the bot:

`/promo WELCOME 20 100 50 2027-01-31 first`

That means: code WELCOME, $20 extra, on a top up of $100 or more, for 50 people, until 31 January 2027, first top up only. The date and `first` can be left out. `/promo` lists your codes with their links, and `/promo off WELCOME` stops one. Players open the link and press **Start**, or type the code on the **Stars** page.

## Qualification
A player's first 5 online games move their Elo twice as fast. After that a rank shows beside their name: Pawn, Knight, Bishop, Rook, Queen or King.

## Open games
On the home screen press **Create game**. Choose the time and how many play dollars each move adds ($0.01 to $5), then **Create game** again. It stays in the list while you keep Chessbuck open. Anyone can join it from the **Open games** list, whatever their Elo. This is now the only way to start a game. A game already running when you update can still be finished.

From a game with a winner the game keeps 5% of the pot or 5 cents, whichever is more, but never more than the loser put in, so winning never costs money. A draw keeps 5% of each player's own stake. To change the 5 cents, set `MIN_CUT_CENTS` in Coolify.

## Play a friend
A player picks a stake per move and the time, and gets a link to send. Same stake, pot and game cut as an open game. The link works once, for one hour, until they cancel it. It is not in the open games list. If the friend accepts while the creator is away, the bot tells the creator, and the game starts when both are there.

## Invite a friend
Each player has their own invite link, for people who never used the game (who press **Start** from it, or from a Play a friend link). After the new player's first real game (at least 10 half-moves, not aborted) both get $1 of play money, once per new player, with no daily limit. A second reward is built but off: `/referral percent on` also gives the inviter 5% of the play stars that friend tops up (the game adds it; the friend loses nothing). As the owner, `/referral` shows both, `/referral 10` changes the number, `/referral off` and `/referral on` switch the first one.

## Elo test on first join
A new player is offered a test once, before their first real game: three short rounds of 10 moves against the computer, which plays stronger or weaker to match. The result becomes their starting Elo; the 5 qualification games still follow and correct it. **Skip** starts them at 1200. It is rough (about 300 either side). Players who already had an account are not asked. It is on; `ELO_TEST=off` in the environment switches it off.

## Promo messages
As the owner, send `/send` to the bot and pick a ready message (promo code, most wins, invite a friend, tournament, go play). You see it first, then press **Send to all players** or **Only give me the link**. Nothing goes out by itself. Players can send `/stop` to get no more of these, and `/news` to get them again.

## Automatic sending
Off until you switch it on, under `/send` > **Automatic sending** or with `/auto`. First set your time zone: `/auto timezone +3` or `/auto timezone Europe/London`. Then: `/auto wins on` (Mondays: last week's winners and the new week) and `/auto tournament on` (when you make one, and 10 minutes before it starts to those who joined). At most one a day to a player, not counting that reminder; nothing between 21:00 and 9:00 your time; `/stop` is respected; you get a report after each.

## Tournaments
`/tournament 60 30 3+2 20 10 5` makes one that starts in 60 minutes, lasts 30, with 3 | 2 games and prizes of $20, $10 and $5 of play money; `/tournament cancel` stops it. Joining is free and no money is played for. Players who joined and are free are paired again and again; a win is 2 points, a draw 1. A game scores after 10 half-moves or a mate, and only two games between the same two players score. Prizes need at least 3 players who played. A player who does not make their first move is paused until they press Resume.

## Play again
After a game either player can ask for another with the same stake and time. Colours swap and the pot starts empty. The other player has 30 seconds to accept; if they decline, leave or do not answer, nothing is taken. Only the first rated game of the day between two players changes ratings, and on the weekly list only one win a day counts against the same player.

## Most wins of the week
The list counts wins in the week (Monday 00:00 UTC to the next), in games of at least 10 half-moves. Only one win a day counts against the same player. A place needs 3 wins against 3 different players; equal wins go to whoever got there first. Prizes for places 1 to 10: 300, 200, 150, then 50 play stars each, added once when the week ends. Number 1 wears a crown for the next week. No entry fee. As the owner, `/prizes` shows them, `/prizes` with ten numbers changes them, `/prizes off` and `/prizes on` switch the stars off and on.

## Who the owner is
Only the Telegram account **@D1haxxx** gets the owner page, statistics and commands. The first time that account presses **Start** or opens the game, its Telegram number is remembered, so changing the username later changes nothing, and someone else taking the name gets nothing. If `OWNER_ID` is set in Coolify it wins, so leave it empty unless it is your own number.


## News (only you can send it)
- **News and invites:** `/announce` and `/invite` show a preview with **Send to all players** and **Only give me the link**. Nothing goes out until you press one. Afterwards the bot says how many got it and why the others did not.

## Who played and who left (only you see it)
In **Profile**, under your owner controls: **Last 7 days** (players, how many came back, games started, finished and left, how they end, which times and stakes people pick) and day by day. Below those, **Last games** (who won and how, and whether someone had already left) and **Who came and left**. Times are your device's. Leaving does not end a game: the player's clock keeps running, and if it runs out they lose on time.

## Cash out fee
The demo cash out keeps 5% of the amount (`CASH_FEE_PERCENT`). The history and receipt show the fee and what reaches the demo wallet. It is play money only.

## Cash out receipts
A cash out is a demo: nothing is paid. The bot sends the player a receipt picture with the number and date in their chat.

## If you delete things
Redeploying keeps player data. **Deleting the app in Coolify with its volumes** removes it.

## Private owner bot and Mac dashboard

1. In Telegram, open @BotFather and use /newbot to create a second bot for owner access.
2. In your existing Coolify app environment variables, set `OWNER_BOT_TOKEN` to the new bot's token. Keep `BOT_TOKEN` as the player bot token.
3. Set `OWNER_ID` to your numeric Telegram user ID. You can get it by sending /id to the player bot. Do not use a username.
4. Save and redeploy. Keep `PUBLIC_URL` set to the HTTPS address of Chessbuck.
5. Send /dashboard to the new private bot. Open its one-use link in your Mac browser. Links expire after five minutes. Sessions expire after eight hours or a server restart.

The dashboard is at `/owner`. It includes game activity, house gains and losses, the 110% minimum and 150% goal, and the owner command console. The private bot also supports /stats and /help. Only the configured numeric owner ID receives replies. Never share either token or the sign-in link.
