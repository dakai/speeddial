# syntax=docker/dockerfile:1

FROM docker.io/oven/bun:1-alpine AS build
WORKDIR /app

COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

FROM docker.io/oven/bun:1-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data \
    SCREENSHOT_BROWSER=chromium-headless-shell

COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/package.json ./package.json

# chromium-headless-shell pulls ~230 Alpine packages. The private registry
# drops uploads that take longer than ~60 s, so install the package list in
# small layers instead of one large layer.
RUN apk update >/dev/null 2>&1 && \
    apk add --simulate chromium-headless-shell 2>&1 | sed -n 's/.*Installing \([^ ]*\) .*/\1/p' > /tmp/chromium-pkgs && \
    apk add --no-cache $(sed -n '1,30p' /tmp/chromium-pkgs)
RUN apk update >/dev/null 2>&1 && apk add --no-cache $(sed -n '31,60p' /tmp/chromium-pkgs)
RUN apk update >/dev/null 2>&1 && apk add --no-cache $(sed -n '61,90p' /tmp/chromium-pkgs)
RUN apk update >/dev/null 2>&1 && apk add --no-cache $(sed -n '91,120p' /tmp/chromium-pkgs)
RUN apk update >/dev/null 2>&1 && apk add --no-cache $(sed -n '121,150p' /tmp/chromium-pkgs)
RUN apk update >/dev/null 2>&1 && apk add --no-cache $(sed -n '151,180p' /tmp/chromium-pkgs)
RUN apk update >/dev/null 2>&1 && apk add --no-cache $(sed -n '181,210p' /tmp/chromium-pkgs)
RUN apk update >/dev/null 2>&1 && apk add --no-cache $(sed -n '211,260p' /tmp/chromium-pkgs)
RUN apk add --no-cache chromium-headless-shell && rm -f /tmp/chromium-pkgs && \
    mkdir -p /data/uploads /data/bing /data/backgrounds && chown -R bun:bun /data

USER bun
EXPOSE 8080
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/api/health >/dev/null || exit 1

CMD ["bun", "server/index.ts"]
