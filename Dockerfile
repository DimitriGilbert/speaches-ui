# Dev/build sandbox for speaches-ui.
# Agents edit files on the host; EVERY dependency install / build / run happens
# inside this container via:  docker compose run --rm app <command>
#
# This is the package-manager-threat mitigation: untrusted postinstall scripts,
# native build steps, etc. execute inside the container, not on your host machine.

FROM node:22-slim

# ripgrep + build-essentials + git + curl so agent search/build work inside the sandbox
RUN apt-get update \
 && apt-get install -y --no-install-recommends ripgrep ca-certificates git make g++ curl \
 && rm -rf /var/lib/apt/lists/*

# pnpm is shipped with corepack in node:22-slim; enable a recent stable version.
RUN corepack enable && corepack prepare pnpm@latest --activate

# Persist the pnpm content-addressable store across runs in a named volume,
# mounted OUTSIDE the workspace so it doesn't pollute the repo. Created as the
# node user (uid 1000) so copy-on-first-mount seeds the volume owned by 1000,
# matching the host user the container runs as.
RUN mkdir -p /pnpm-store && chown -R node:node /pnpm-store

USER node
RUN pnpm config set store-dir /pnpm-store

WORKDIR /workspace
CMD ["sleep", "infinity"]
