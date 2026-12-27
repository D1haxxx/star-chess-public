#!/usr/bin/env bash
# Starts Star Chess with HTTPS on a Linux server. Run it again any time to change settings or update.
# School project: play money only. The game takes no payments.
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "Run it like this:  sudo bash server-setup.sh"; exit 1; }

if ! docker compose version >/dev/null 2>&1; then
  command -v apt-get >/dev/null || { echo "Install Docker first: https://docs.docker.com/engine/install/"; exit 1; }
  echo "Installing Docker..."
  apt-get update -qq
  apt-get install -y -qq docker.io
  apt-get install -y -qq docker-compose-v2 || apt-get install -y -qq docker-compose
  docker compose version >/dev/null 2>&1 || { echo "Install Docker Compose: https://docs.docker.com/compose/install/linux/"; exit 1; }
fi
command -v systemctl >/dev/null && systemctl enable --now docker >/dev/null 2>&1 || true

echo "Star Chess, school project: play money only, no payments."
old() { [ -f .env ] && sed -n "s/^$1=//p" .env | head -1 || true; }
DOMAIN=$(old DOMAIN); BOT_TOKEN=$(old BOT_TOKEN); OWNER_ID=$(old OWNER_ID)
DOMAIN=${DOMAIN:-chess.d1ha.com}

echo
echo "Your web address. A domain that points to this server, or, if you have none, the server's public IP."
read -rp "Domain or IP [${DOMAIN}]: " v; DOMAIN=${v:-$DOMAIN}
DOMAIN=${DOMAIN#https://}; DOMAIN=${DOMAIN%/}
# An IP address gets a free name from sslip.io, so it can have HTTPS too.
[[ $DOMAIN =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] && DOMAIN="${DOMAIN//./-}.sslip.io"
[[ $DOMAIN =~ ^[A-Za-z0-9.-]+$ && $DOMAIN == *.* ]] || { echo "That does not look like a domain or IP."; exit 1; }

read -rsp "Bot token from @BotFather (hidden; Enter keeps the current one): " v; echo; BOT_TOKEN=${v:-$BOT_TOKEN}
[[ $BOT_TOKEN =~ ^[0-9]+:[A-Za-z0-9_-]+$ ]] || { echo "That does not look like a bot token."; exit 1; }

read -rp "Your Telegram ID (shown in the game's Profile; Enter to skip for now) [${OWNER_ID}]: " v; OWNER_ID=${v:-$OWNER_ID}

# Keep any other lines, such as CUT_PERCENT, that were added by hand.
rest=$([ -f .env ] && grep -v -E '^(DOMAIN|BOT_TOKEN|OWNER_ID)=' .env || true)
( umask 077; printf 'DOMAIN=%s\nBOT_TOKEN=%s\nOWNER_ID=%s\n%s\n' "$DOMAIN" "$BOT_TOKEN" "$OWNER_ID" "$rest" > .env )
chmod 600 .env

docker compose up -d --build

echo
echo "Waiting for https://$DOMAIN ..."
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null "https://$DOMAIN" 2>/dev/null; then
    echo "Working. Paste this link into @BotFather:  https://$DOMAIN"
    exit 0
  fi
  sleep 4
done
echo "Not reachable yet. Check that ports 80 and 443 are open and $DOMAIN points here."
echo "Then look at:  sudo docker compose logs --tail 30"
exit 1
