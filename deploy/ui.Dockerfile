# Prod image for the speaches-ui web app (TanStack Start).
# Multi-stage: build in a full node image, run only the compiled server.
#
# Built from the repo root (context: .., dockerfile: deploy/ui.Dockerfile) so it
# can access package.json, src/, etc.

# ---- build ----
FROM node:22-slim AS build
RUN corepack enable && corepack prepare pnpm@latest --activate
RUN apt-get update \
 && apt-get install -y --no-install-recommends ripgrep ca-certificates git make g++ \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# Install deps first (cached layer). pnpm-workspace.yaml carries allowBuilds
# (esbuild/lightningcss/unrs-resolver) so their postinstall scripts run.
COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile || pnpm install

# Build the app. TanStack Start emits a node server under dist/.
COPY . .
RUN pnpm build

# ---- runtime ----
FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

# Only production deps + the build output. server.js (or equivalent) is under dist/.
COPY package.json pnpm-lock.yaml* ./
RUN corepack enable && corepack prepare pnpm@latest --activate \
 && (pnpm install --frozen-lockfile --prod || pnpm install --prod)
COPY --from=build /app/dist ./dist
# Launcher that mounts the build's default fetch handler on Node's http server.
COPY deploy/server-launcher.mjs ./deploy/server-launcher.mjs

EXPOSE 3000
CMD ["node", "deploy/server-launcher.mjs"]
