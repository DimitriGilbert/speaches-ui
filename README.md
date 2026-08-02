# speaches-ui

A phone-friendly web UI for a [**Speaches**](https://github.com/speaches-ai/speaches)
self-hosted STT/TTS server. Speaches is an OpenAI-compatible speech server
(Whisper for transcription, Piper/Kokoro for synthesis). This repo is **only
the web app** plus its dev sandbox and prod compose stack.

- **Transcribe** — record from the mic or upload audio → text.
- **Speak** — type text → downloadable audio.
- **Live** — realtime streaming transcription over WebSocket as you talk.

> Built with TanStack Start + TanStack Query + shadcn/ui + Tailwind.

---

## TL;DR

```bash
# 1. Dev: all installs/build/run happen INSIDE the sandbox container.
cp .env.example .env && chmod 600 .env   # then set SPEACHES_URL
docker compose run --rm app pnpm install
docker compose run --rm -p 4180:4180 app pnpm vite dev --host 0.0.0.0 --port 4180
#   → http://localhost:4180

# 2. Prod: run the full stack — Speaches + this UI + Caddy.
docker compose -f deploy/compose.yaml -f deploy/compose.cpu.yaml up -d --build
# phone → http://<your-server>:8080
```

---

## Project layout

| Path | Purpose |
|------|---------|
| `docker-compose.yml` | **Dev sandbox.** Run all `pnpm`/`vite`/`tsc` here. |
| `deploy/` | **Prod stack.** Speaches + UI + Caddy. |
| `src/routes/api/` | Server routes that proxy to Speaches (keeps `SPEACHES_URL` server-side, no CORS). |

See [`AGENTS.md`](./AGENTS.md) for the **mandatory sandbox rule**: never run
package/build tools on the host.

---

## Development (in the sandbox)

Everything runs inside the container defined by `Dockerfile` + `docker-compose.yml`.

```bash
docker compose build                                   # build the sandbox image
docker compose run --rm app pnpm install               # install deps
docker compose run --rm app pnpm check-types           # typecheck
docker compose run --rm app pnpm build                 # production build

# dev server — publish the port AND make Vite bind 0.0.0.0 so the host can
# reach it (the sandbox service declares no ports of its own).
docker compose run --rm -p 4180:4180 app pnpm vite dev --host 0.0.0.0 --port 4180
```

The app expects a Speaches server reachable at `SPEACHES_URL`. From inside the
container, a Speaches running directly on the host is reachable via
`http://host.docker.internal:8000` (see `.env.example`).

---

## Production deployment

The `deploy/` stack runs three services on a private compose network:

```
phone ──► caddy:80 ─┬─ /v1/* ─────► speaches:8000   (REST + WS /v1/realtime)
                    └─ everything ─► ui:3000         (TanStack Start node server)
```

Single origin = no CORS, and the realtime WebSocket goes through the proxy.

```bash
# CPU
docker compose -f deploy/compose.yaml -f deploy/compose.cpu.yaml up -d --build
# NVIDIA GPU (needs nvidia-container-toolkit on the host)
docker compose -f deploy/compose.yaml -f deploy/compose.cuda.yaml up -d --build
```

Then open `http://<your-server>:8080` from your phone.

### Pull the default models before first use

Speaches downloads models lazily, but pre-pulling avoids a long first request:

```bash
# run the CLI inside the speaches container
docker compose -f deploy/compose.yaml -f deploy/compose.cpu.yaml exec speaches \
  uvx speaches-cli model download Systran/faster-distil-whisper-small.en
docker compose -f deploy/compose.yaml -f deploy/compose.cpu.yaml exec speaches \
  uvx speaches-cli model download speaches-ai/Kokoro-82M-v1.0-ONNX
```

### Smoke test the API (once Speaches is up)

```bash
# health
curl -s http://localhost:8000/health
# list models
curl -s http://localhost:8000/v1/models | head
# transcribe (needs an audio file)
curl -s http://localhost:8000/v1/audio/transcriptions -F file=@some.wav -F model=Systran/faster-distil-whisper-small.en
# speak
curl -s http://localhost:8000/v1/audio/speech -H 'Content-Type: application/json' \
  --output out.mp3 \
  -d '{"input":"Hello world","model":"speaches-ai/Kokoro-82M-v1.0-ONNX","voice":"af_heart"}'
```

And through the UI's own proxy (proves the whole chain end-to-end):

```bash
curl -s http://localhost:8080/api/health        # → {"ok":true}
curl -s http://localhost:8080/api/models        # → model list
```

---

## Exposing it from your phone

Port 8080 is LAN-only by default. For secure off-LAN access, front Caddy with:

- **Tailscale Serve** (simplest): `tailscale serve --bg --https 8080 http://localhost:8080`
- **Cloudflare Tunnel** for a real hostname.

Auth on the UI is intentionally not built — keep it behind a private network.

---

## First deploy checklist

1. **Pick CPU or GPU** — `deploy/compose.cpu.yaml` (anywhere) or
   `deploy/compose.cuda.yaml` (needs `nvidia-container-toolkit`).
2. **Bring the stack up:**
   `docker compose -f deploy/compose.yaml -f deploy/compose.cpu.yaml up -d --build`
3. **Pre-pull models** (avoids a long first request) — the two commands under
   "Pull the default models before first use" above.
4. **Sanity-check** the proxy: `curl http://localhost:8080/api/health` → `{"ok":true}`.
5. **Open from the phone** at `http://<server-ip>:8080`.
6. **(Optional) TLS/off-LAN** via Tailscale Serve or a Cloudflare Tunnel.

## Architecture

```
            ┌──────────── prod (deploy/) ────────────┐
 phone ──►  │ caddy:80 ──┬─ /v1/* ──► speaches:8000   │  (REST + WS realtime)
            │            └─ /* ─────► ui:3000        │  (TanStack Start SSR)
            └────────────────────────────────────────┘
                                 ▲
                                 │  server-side fetch (SPEACHES_URL never
                                 │  reaches the browser; no CORS)
            ui:3000 /api/* proxy routes (src/routes/api/*)
```

- **Single origin** through Caddy — the browser only ever talks to one host, so
  the realtime WebSocket works with no CORS/`wss` headaches.
- **`SPEACHES_URL` is server-only** — read in `src/env.ts` (t3env), used by
  `src/lib/speaches.ts`, never shipped to the client.
- **Dev vs prod realtime URL** is resolved by `/api/realtime-url`: dev points
  the browser straight at the Speaches server; prod rewrites it to the
  same-origin path through Caddy.
