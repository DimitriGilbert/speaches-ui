import { createFileRoute } from '@tanstack/react-router'
import { realtimeWsUrl } from '#/lib/speaches'
import { speachesBaseUrl } from '#/env'

async function handler({ request }: { request: Request }) {
  const url = new URL(request.url)
  const model = url.searchParams.get('model') ?? ''
  const language = url.searchParams.get('language') ?? undefined

  // Prod topology: Speaches is on the private compose network and unreachable
  // from the browser, so the browser must go through Caddy on the same origin
  // it loaded the page from. Dev: point directly at the Speaches server.
  const isPrivateUpstream =
    /:\/\/speaches(:|$)|\.local|\.svc\.cluster/.test(speachesBaseUrl) ||
    !/localhost|127\.0\.0\.1|host\.docker\.internal/.test(speachesBaseUrl)

  const params = new URLSearchParams({ model, intent: 'transcription' })
  if (language) params.set('language', language)

  const wsUrl = isPrivateUpstream
    ? `${url.origin.replace(/^http/, 'ws')}/v1/realtime?${params}`
    : realtimeWsUrl({ model, language })

  return Response.json({ url: wsUrl })
}

export const Route = createFileRoute('/api/realtime-url')({
  server: {
    handlers: {
      GET: handler,
    },
  },
})
