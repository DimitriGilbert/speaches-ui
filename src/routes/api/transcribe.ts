import { createFileRoute } from '@tanstack/react-router'
import { transcribe, SpeachesError } from '#/lib/speaches'

async function handler({ request }: { request: Request }) {
  const form = await request.formData()
  const file = form.get('file')
  const model = form.get('model')
  const language = form.get('language')

  if (!(file instanceof Blob) || file.size === 0) {
    return Response.json({ error: 'missing audio file' }, { status: 400 })
  }
  if (typeof model !== 'string' || !model) {
    return Response.json({ error: 'missing model' }, { status: 400 })
  }

  const opts: Record<string, string> = {}
  if (typeof language === 'string' && language) opts.language = language

  try {
    const filename = file instanceof File ? file.name : 'audio.webm'
    const result = await transcribe(file, model, filename, opts)
    return Response.json(result)
  } catch (e) {
    const status = e instanceof SpeachesError ? e.status : 502
    return Response.json(
      { error: e instanceof Error ? e.message : 'upstream error' },
      { status },
    )
  }
}

export const Route = createFileRoute('/api/transcribe')({
  server: {
    handlers: {
      POST: handler,
    },
  },
})
