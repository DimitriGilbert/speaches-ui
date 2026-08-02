import { createFileRoute } from '@tanstack/react-router'
import { createVoice, SpeachesError } from '#/lib/speaches'

async function handler({ request }: { request: Request }) {
  // request.formData() throws if the content-type isn't multipart/form-data
  // (e.g. an empty or JSON body) — catch that and return a clean 400 rather
  // than letting it bubble up as an unhandled 500.
  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return Response.json(
      { error: 'expected multipart/form-data with file + name fields' },
      { status: 400 },
    )
  }
  const file = form.get('file')
  const name = form.get('name')

  if (!(file instanceof Blob) || file.size === 0) {
    return Response.json({ error: 'missing audio file' }, { status: 400 })
  }
  if (typeof name !== 'string' || !name) {
    return Response.json({ error: 'missing voice name' }, { status: 400 })
  }

  try {
    const filename = file instanceof File ? file.name : 'voice.wav'
    const result = await createVoice(file, name, filename)
    return Response.json(result)
  } catch (e) {
    const status = e instanceof SpeachesError ? e.status : 502
    return Response.json(
      { error: e instanceof Error ? e.message : 'upstream error' },
      { status },
    )
  }
}

export const Route = createFileRoute('/api/voices')({
  server: {
    handlers: {
      POST: handler,
    },
  },
})
