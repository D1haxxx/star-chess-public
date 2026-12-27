#!/bin/bash
# Double-click to install (first time), build and start Star Chess. Close this window to stop it.
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.homebrew/bin"
stop() { echo; echo "$1"; read -r -p "Press Return to close."; exit 1; }
command -v node >/dev/null || stop "Node.js is not installed. Get the LTS version from https://nodejs.org and run this again."
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=13)?0:1)' \
  || stop "Node.js $(node -v) is too old. Version 22.13 or newer is needed: https://nodejs.org"
[ -d node_modules ] || npm install || stop "Install failed. Check your internet connection."
npm run build || stop "Build failed."
(sleep 1.5; open http://localhost:8787) &
npm start || stop "The server stopped."
