FROM node:22-slim

ENV NODE_ENV=production \
    PORT=8080 \
    HOME=/home/node \
    PATH=/home/node/.local/share/vira-make/bin:$PATH

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg poppler-utils tesseract-ocr tesseract-ocr-eng tesseract-ocr-por curl ca-certificates xz-utils \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --chown=node:node index.js convert.js ./
COPY --chown=node:node views ./views
COPY --chown=node:node public ./public
COPY --chown=node:node setup-converters.sh ./setup-converters

USER node
RUN chmod +x ./setup-converters && ./setup-converters

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:$PORT/api/health" || exit 1

CMD ["node", "index.js"]
