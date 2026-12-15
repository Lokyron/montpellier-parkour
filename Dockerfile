# Stage 1: Build the React/Vite frontend
FROM node:22-bookworm-slim AS web-builder

WORKDIR /build/web

COPY web/package*.json ./
RUN npm ci

COPY web/ ./
RUN npm run build

# Stage 2: Production Node.js runtime (Node 22 provides N-API v10 required by better-sqlite3@13)
FROM node:22-bookworm-slim AS runner

ENV NODE_ENV=production \
    PORT=3001 \
    DB_PATH=/data/amp.db \
    UPLOADS_DIR=/data/uploads

WORKDIR /app/server

COPY server/package*.json ./
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && npm ci --omit=dev \
    && apt-get purge -y --auto-remove python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY server/ ./
COPY --from=web-builder /build/web/dist /app/web/dist

WORKDIR /app

RUN mkdir -p /data/uploads \
    && chown -R node:node /data /app

USER node

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3001/api/health').then((r) => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1))"]

CMD ["node", "server/src/index.js"]
