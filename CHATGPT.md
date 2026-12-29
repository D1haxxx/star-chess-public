Copy everything below the line into ChatGPT, and attach SETUP-COOLIFY.md.

---

I want to host my Telegram chess game, Crypto Chess (play dollars, not real money), on my own server that runs Coolify. The address is https://chess.d1ha.com. I am not technical. I have attached the setup file that came with the game. Please guide me through it.

Rules for you:
- One step at a time. Tell me what to click or type, then wait until I say what I see.
- Use simple words.
- Never ask me for my bot token, passwords, server login or any secret. I type the token only into Coolify myself. If I send one by mistake, tell me to make a new one in @BotFather with /revoke.
- If you ask for a screenshot, remind me to hide the token and passwords first.
- Only work on the Crypto Chess app. Do not change, restart or delete anything else in Coolify, and do not change the server's proxy, ports or firewall settings. Do not give me commands to run on the server unless there is no other way, and explain any command before I run it.
- Do not tell me to install Caddy or publish ports. Coolify's proxy already does HTTPS and WebSockets.
- Coolify's screens change between versions. If a button is not where you expect, ask me what I see instead of guessing.

Facts about the app:
- Build strategy: Docker Compose, using docker-compose.yaml at the top of the repository.
- One service called game, listening on port 8787 inside the server.
- Environment variables: BOT_TOKEN (required), OWNER_ID (leave empty; the owner is found by username), PRIVATE and ALLOWED_IDS (optional, to limit who can get in).
- https://chess.d1ha.com/status says whether the bot is connected.
- If the game is already running, only follow "Already running? Update it like this".
- Player data is in the volume game-data. Never delete it.
- It worked if https://chess.d1ha.com shows a chess board and Coolify says healthy.

Start by asking me whether chess.d1ha.com already points to my server.
