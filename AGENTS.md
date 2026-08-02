# Project Agent Guide — speaches-ui

A TanStack Start web UI for a [Speaches](https://github.com/speaches-ai/speaches)
STT/TTS server. The UI talks to an OpenAI-compatible speech server; this repo
contains only the web app plus its dev sandbox and prod compose stack.

## Sandbox rule (MANDATORY)

All dependency installs, builds, tests, and runs happen INSIDE the project
container — never on the host. Use:

    docker compose run --rm app <command>

Examples:
- `docker compose run --rm app pnpm install`
- `docker compose run --rm app pnpm check-types`
- `docker compose run --rm app pnpm build`
- `docker compose run --rm app pnpm dev`   # long-running dev server

Do NOT run `npm`, `pnpm`, `npx`, `yarn`, `pnpm dlx`, `vite`, `tsc`, or any
package/build tool directly on the host shell.

## Why

Untrusted package postinstall scripts and native build steps are the primary
supply-chain threat. Running them in the container limits blast radius to the
throwaway/rebuildable container, not the always-on host machine.

## What you MAY do on the host

- Read and edit source files (the project dir is bind-mounted).
- Run git commands.
- Talk to the AI harnesses (t3, codex, claude, opencode).

## Two Docker uses — don't mix them up

| File | Purpose |
|------|---------|
| `./docker-compose.yml` | **Dev sandbox.** `docker compose run --rm app …`. Use this for all dev/build. |
| `./deploy/*` | **Prod stack.** Speaches server + this UI + Caddy, run in production. NOT used for dev. |

## Secrets / config

Runtime config lives in `.env` (gitignored, `chmod 600`), injected with
`docker compose run --rm --env-file .env app …`. Never print it. See
`.env.example` for available variables.

## Stack

- **TanStack Start** (file-based router, server routes) + **TanStack Query**
- **shadcn/ui** + **Tailwind CSS v4**
- Server-side proxy routes under `src/routes/api/` forward to the Speaches
  server so the browser only ever talks to one origin.

## Backend (Speaches) facts

- OpenAI-compatible API. Default models (CPU-friendly):
  - STT: `Systran/faster-distil-whisper-small.en`
  - TTS: `speaches-ai/Kokoro-82M-v1.0-ONNX`, voice `af_heart`
- Endpoints: `POST /v1/audio/transcriptions`, `POST /v1/audio/speech`,
  `GET /v1/models`, `GET /health`, `WS /v1/realtime`.
- No API key required by Speaches itself.
