/**
 * Browser-side fetch helpers for our own /api/* proxy routes.
 *
 * The UI never talks to Speaches directly — these hit the same-origin server
 * routes in src/routes/api/*, which keeps SPEACHES_URL server-side and avoids
 * CORS.
 */

export interface HealthResponse {
  ok: boolean
}

/** A single TTS voice. Returned per-model in /v1/models (`voices` array). */
export interface VoiceItem {
  id: string
  name: string
  language: string
  gender?: string
}

export interface ModelListItem {
  id: string
  object: 'model'
  created?: number
  owned_by?: string
  task?: 'automatic-speech-recognition' | 'text-to-speech'
  /** Voices supported by THIS model (TTS only). Sourced from /v1/models. */
  voices?: VoiceItem[]
}
export interface ModelListResponse {
  object: 'list'
  data: ModelListItem[]
}

export interface TranscriptionResponse {
  text: string
}

/** Poll /api/health → { ok }. */
export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const res = await fetch('/api/health', { signal })
  // 502 when Speaches is down; still parse the body.
  return (await res.json()) as HealthResponse
}

/** GET /api/models → OpenAI-style model list. */
export async function fetchModels(signal?: AbortSignal): Promise<ModelListResponse> {
  const res = await fetch('/api/models', { signal })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error ?? `failed to load models (${res.status})`)
  }
  return (await res.json()) as ModelListResponse
}

/**
 * POST /api/transcribe — multipart upload. Returns the transcribed text.
 */
export async function postTranscribe(
  file: Blob,
  model: string,
  opts: { language?: string; filename?: string } = {},
): Promise<TranscriptionResponse> {
  const form = new FormData()
  form.append('file', file, opts.filename ?? 'audio.webm')
  form.append('model', model)
  if (opts.language) form.append('language', opts.language)

  const res = await fetch('/api/transcribe', { method: 'POST', body: form })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error ?? `transcription failed (${res.status})`)
  return body as TranscriptionResponse
}

/** Response from POST /api/voices (clone-sample registration). */
export interface CreatedVoice {
  id: string
  name: string
  path: string
}

/**
 * POST /api/voices — register a voice-cloning sample via our proxy.
 *
 * Returns the new voice id; callers should invalidate ['models'] so the
 * new voice appears under cloning-capable models in the dropdown.
 */
export async function registerVoice(
  name: string,
  wavBlob: Blob,
  opts: { filename?: string } = {},
): Promise<CreatedVoice> {
  const form = new FormData()
  form.append('file', wavBlob, opts.filename ?? 'voice.wav')
  form.append('name', name)

  const res = await fetch('/api/voices', { method: 'POST', body: form })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error ?? `voice upload failed (${res.status})`)
  return body as CreatedVoice
}

/**
 * POST /api/speak — returns synthesized audio as an object URL ready for an
 * <audio> element. Caller is responsible for revoking the URL.
 */
export async function postSpeak(
  input: string,
  model: string,
  voice: string,
  opts: { response_format?: string; speed?: number } = {},
): Promise<{ url: string; contentType: string; bytes: number }> {
  const res = await fetch('/api/speak', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      input,
      model,
      voice,
      response_format: opts.response_format,
      speed: opts.speed,
    }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error ?? `synthesis failed (${res.status})`)
  }
  const buf = await res.arrayBuffer()
  const contentType = res.headers.get('content-type') ?? 'audio/mpeg'
  const blob = new Blob([buf], { type: contentType })
  return { url: URL.createObjectURL(blob), contentType, bytes: blob.size }
}

/** GET /api/realtime-url?model=... → the ws URL to open for live transcription. */
export async function fetchRealtimeUrl(
  model: string,
  language?: string,
): Promise<string> {
  const params = new URLSearchParams({ model })
  if (language) params.set('language', language)
  const res = await fetch(`/api/realtime-url?${params}`)
  if (!res.ok) throw new Error('failed to resolve realtime URL')
  const body = (await res.json()) as { url: string }
  return body.url
}
