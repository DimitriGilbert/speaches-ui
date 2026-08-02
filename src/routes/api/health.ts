import { createFileRoute } from '@tanstack/react-router'
import { getHealth } from '#/lib/speaches'

async function handler() {
  const ok = await getHealth()
  return new Response(JSON.stringify({ ok }), {
    status: ok ? 200 : 502,
    headers: { 'content-type': 'application/json' },
  })
}

export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: handler,
    },
  },
})
