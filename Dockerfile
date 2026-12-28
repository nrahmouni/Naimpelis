FROM node:22-bookworm-slim AS builder

WORKDIR /app

ENV NODE_OPTIONS="--max-old-space-size=2048"
ENV CI=true

COPY package*.json ./
RUN (npm ci --no-audit --no-fund --legacy-peer-deps || npm install --no-audit --no-fund --legacy-peer-deps) && npm cache clean --force

COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS prod-deps

WORKDIR /app

ENV CI=true

COPY package*.json ./
RUN (npm ci --omit=dev --no-audit --no-fund --legacy-peer-deps || npm install --omit=dev --no-audit --no-fund --legacy-peer-deps) && npm cache clean --force
# Verify server-side QR rendering against the production-only dependency set.
RUN node --input-type=module -e "import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import { QRCodeSVG } from 'qrcode.react'; if (!renderToStaticMarkup(React.createElement(QRCodeSVG, { value: 'riffan-production-smoke' })).includes('<svg')) process.exit(1)"

FROM node:22-bookworm-slim AS runner

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
       ffmpeg curl ca-certificates tini fontconfig python3-opencv opencv-data \
       chromium fonts-liberation \
       fonts-roboto fonts-lato fonts-open-sans fonts-dejavu-core \
  && (apt-get install -y --no-install-recommends fonts-montserrat fonts-bebas-neue fonts-inter || true) \
  && fc-cache -f \
  && apt-get clean \
  && rm -rf /var/lib/apt/lists/* /tmp/* /var/tmp/*

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/app/data
ENV FFMPEG_PATH=/usr/bin/ffmpeg
ENV FFPROBE_PATH=/usr/bin/ffprobe
ENV CINESTUDIO_ROLE=web
ENV CINESTUDIO_WORKER_MODE=inline
ENV CINESTUDIO_V4_ENABLED=1
ENV CINE_MAX_CONCURRENT_JOBS=1
ENV CINESTUDIO_V4_PYTHON=/usr/bin/python3
ENV CINESTUDIO_V4_ANALYZER=/app/sourceAnalyzer.py
ENV CINE_FFMPEG_THREADS=2
ENV CINETIC_CHROME_PATH=/usr/bin/chromium
ENV UV_THREADPOOL_SIZE=8
ENV NODE_OPTIONS="--max-old-space-size=2048"

RUN mkdir -p /app/data

COPY --from=prod-deps /app/package.json ./package.json
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server
COPY --from=builder /app/public ./public
COPY --from=builder /app/assets/music ./assets/music
COPY --from=builder /app/schema ./schema
COPY --from=builder /app/server/services/cineStudioV4/sourceAnalyzer.py ./sourceAnalyzer.py

VOLUME ["/app/data"]

EXPOSE 3000
STOPSIGNAL SIGTERM

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS --max-time 4 "http://127.0.0.1:${PORT:-3000}/api/health" || exit 1

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist-server/server.mjs"]
