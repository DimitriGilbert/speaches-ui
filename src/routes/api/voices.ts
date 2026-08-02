import { createFileRoute } from '@tanstack/react-router'
import { speachesBaseUrl, SpeachesError } from '#/lib/speaches'

async function handler() {
  const res = await fetch(`${speachesBaseUrl}/v1/audio/voices`)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new SpeachesError(res.status, body)
  }
  const data = await res.json()
  return Response.json(data)
}

export const Route = createFileRoute('/api/voices')({
  server: {
    handlers: {
      GET: async () => {
        try {
          return await handler()
        } catch (e) {
          const status = e instanceof SpeachesError ? e.status : 502
          return Response.json(
            { error: e instanceof Error ? e.message : 'upstream error' },
            { status },
          )
        }
      },
    },
  },
})
