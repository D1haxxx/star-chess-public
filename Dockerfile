FROM node:22-slim
WORKDIR /app
COPY . .
RUN npm ci && npm run build && npm prune --omit=dev
ENV HOST=0.0.0.0 NODE_ENV=production
CMD ["node", "server/index.js"]
