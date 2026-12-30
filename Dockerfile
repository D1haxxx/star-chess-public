FROM node:22-slim
WORKDIR /app
COPY . .
# Keep only the Stockfish variant used by Chessbuck. Clean npm in this layer.
RUN npm ci && npm run build && npm prune --omit=dev \
    && find node_modules/stockfish/bin -type f ! -name 'stockfish-19-lite-single.js' ! -name 'stockfish-19-lite-single.wasm' -delete \
    && rm -rf /root/.npm
ENV HOST=0.0.0.0 NODE_ENV=production
CMD ["node", "server/index.js"]
