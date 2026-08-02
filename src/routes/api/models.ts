import { createFileRoute } from '@tanstack/react-router'
import { listModels, SpeachesError } from '#/lib/speaches'

async function handler() {
  try {
    const models = await listModels()
    return Response.json(models)
  } catch (e) {
    const status = e instanceof SpeachesError ? e.status : 502
    return Response.json(
      { error: e instanceof Error ? e.message : 'upstream error' },
      { status },
    )
  }
}

export const Route = createFileRoute('/api/models')({
  server: {
    handlers: {
      GET: handler,
    },
  },
})
