FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts/engine.mjs ./scripts/engine.mjs
RUN npm ci
COPY . .
# Keep the exact same engine used in production.
RUN npm run build && npm prune --omit=dev \
    && find node_modules/stockfish/bin -type f ! -name 'stockfish-19-lite-single.js' ! -name 'stockfish-19-lite-single.wasm' -delete \
    && rm -rf /root/.npm

FROM node:22-slim AS runtime
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/shared ./shared
ENV HOST=0.0.0.0 NODE_ENV=production
CMD ["node", "server/index.js"]
