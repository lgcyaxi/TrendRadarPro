# syntax=docker/dockerfile:1

# ── Builder ───────────────────────────────────────────────────────────────────
# better-sqlite3 is a native addon, so the builder needs a toolchain and must
# share the runtime's base image (same glibc/ABI) for the compiled binary to load.
# node:22-bookworm-slim (multi-architecture manifest)
FROM node@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS builder
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app

COPY . .
RUN pnpm install --frozen-lockfile && pnpm build \
  && rm -rf node_modules packages/*/node_modules \
  && pnpm install --prod --frozen-lockfile --offline \
  && rm -rf packages/*/src packages/*/tsconfig.json packages/*/tsup.config.ts

# ── Runtime ───────────────────────────────────────────────────────────────────
# node:22-bookworm-slim (multi-architecture manifest)
FROM node@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS runtime
RUN corepack enable
WORKDIR /app
ENV NODE_ENV=production

# Keep workspace symlinks and the compiled native addon (same Node ABI).
COPY --from=builder /app/package.json /app/package.json
COPY --from=builder /app/node_modules /app/node_modules
COPY --from=builder /app/config /app/config
COPY --from=builder /app/packages /app/packages
COPY --from=builder /app/LICENSE /app/NOTICE /app/THIRD_PARTY_NOTICES.md /app/
COPY --from=builder /app/docs/LICENSE-GPL-3.0 /app/docs/LICENSE-GPL-3.0

# Data lives here; mount a volume to persist it.
VOLUME ["/app/output"]

# 3000 = web dashboard (serve), 3001 = daemon health endpoint.
EXPOSE 3000 3001

# `docker run <image>` → daemon. Override the command for one-shot runs, e.g.
# `docker run --rm <image> crawl` or `... report`.
ENTRYPOINT ["node", "packages/cli/dist/index.js"]
CMD ["daemon", "--interval", "30", "--health-port", "3001"]
