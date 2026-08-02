import { createFileRoute } from '@tanstack/react-router'
import { synthesize, SpeachesError } from '#/lib/speaches'

async function handler({ request }: { request: Request }) {
  let body: {
    input?: string
    model?: string
    voice?: string
    response_format?: string
    speed?: number
  }
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'invalid JSON body' }, { status: 400 })
  }

  const { input, model, voice } = body
  if (typeof input !== 'string' || !input.trim()) {
    return Response.json({ error: 'missing input text' }, { status: 400 })
  }
  if (typeof model !== 'string' || !model) {
    return Response.json({ error: 'missing model' }, { status: 400 })
  }
  if (typeof voice !== 'string' || !voice) {
    return Response.json({ error: 'missing voice' }, { status: 400 })
  }

  try {
    const { blob, contentType } = await synthesize(input, model, voice, {
      response_format: body.response_format,
      speed: body.speed,
    })
    return new Response(blob, { headers: { 'content-type': contentType } })
  } catch (e) {
    const status = e instanceof SpeachesError ? e.status : 502
    return Response.json(
      { error: e instanceof Error ? e.message : 'upstream error' },
      { status },
    )
  }
}

export const Route = createFileRoute('/api/speak')({
  server: {
    handlers: {
      POST: handler,
    },
  },
})
