/**
 * Server-side typed client for the Speaches OpenAI-compatible API.
 *
 * Used only from api proxy routes (src/routes/api/*) so that SPEACHES_URL and
 * any server credentials never reach the browser. The browser talks to our own
 * /api/* endpoints instead.
 *
 * Reference: https://github.com/speaches-ai/speaches
 */
import { speachesBaseUrl } from '#/env'

export { speachesBaseUrl }

/** OpenAI-style model list item. */
export interface SpeachesModel {
  id: string
  object: 'model'
  created?: number
  owned_by?: string
  /** Speaches extension: the task the model performs. */
  task?: 'automatic-speech-recognition' | 'text-to-speech'
}

export interface SpeachesModelList {
  object: 'list'
  data: SpeachesModel[]
}

/** Transcription response (text mode). */
export interface TranscriptionResult {
  text: string
}

/** Error thrown when Speaches returns a non-OK response. */
export class SpeachesError extends Error {
  status: number
  body: string
  constructor(status: number, body: string, message?: string) {
    super(message ?? `Speaches returned ${status}`)
    this.status = status
    this.body = body
    this.name = 'SpeachesError'
  }
}

async function parseError(res: Response): Promise<never> {
  const body = await res.text().catch(() => '')
  throw new SpeachesError(
    res.status,
    body,
    `Speaches ${res.status}: ${body.slice(0, 200) || res.statusText}`,
  )
}

/** GET /health — Speaches health probe. Returns true if healthy. */
export async function getHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${speachesBaseUrl}/health`, {
      // A short timeout-ish signal: Speaches responds instantly to /health.
      headers: { accept: 'application/json' },
    })
    return res.ok
  } catch {
    return false
  }
}

/** GET /v1/models — list available (downloaded + downloadable) models. */
export async function listModels(): Promise<SpeachesModelList> {
  const res = await fetch(`${speachesBaseUrl}/v1/models`)
  if (!res.ok) await parseError(res)
  return (await res.json()) as SpeachesModelList
}

/**
 * POST /v1/audio/transcriptions — transcribe an audio blob.
 *
 * @param file the audio file/blob (webm/wav/mp3/...)
 * @param model the STT model id, e.g. Systran/faster-distil-whisper-small.en
 * @param filename filename hint for the multipart upload
 * @param opts extra OpenAI params (language, response_format, ...)
 */
export async function transcribe(
  file: Blob,
  model: string,
  filename = 'audio.webm',
  opts: Record<string, string> = {},
): Promise<TranscriptionResult> {
  const form = new FormData()
  form.append('file', file, filename)
  form.append('model', model)
  form.append('response_format', 'json')
  for (const [k, v] of Object.entries(opts)) form.append(k, v)

  const res = await fetch(`${speachesBaseUrl}/v1/audio/transcriptions`, {
    method: 'POST',
    body: form,
  })
  if (!res.ok) await parseError(res)
  // response_format=json → { text: "..." }
  return (await res.json()) as TranscriptionResult
}

/** Response from POST /v1/audio/voices (clone-sample registration). */
export interface CreatedVoice {
  id: string
  name: string
  path: string
}

/**
 * POST /v1/audio/voices — register a voice-cloning sample.
 *
 * Uploads a wav sample; the backend saves it and it appears as a voice
 * under cloning-capable models (e.g. chatterbox) in /v1/models.
 *
 * @param file the wav sample blob
 * @param name the voice id (lowercase letters, digits, hyphen, underscore)
 * @param filename filename hint for the multipart upload
 */
export async function createVoice(
  file: Blob,
  name: string,
  filename = 'voice.wav',
): Promise<CreatedVoice> {
  const form = new FormData()
  form.append('file', file, filename)
  form.append('name', name)

  const res = await fetch(`${speachesBaseUrl}/v1/audio/voices`, {
    method: 'POST',
    body: form,
  })
  if (!res.ok) await parseError(res)
  return (await res.json()) as CreatedVoice
}

/**
 * POST /v1/audio/speech — synthesize speech from text.
 *
 * @returns the raw audio bytes with the given content type.
 */
export async function synthesize(
  input: string,
  model: string,
  voice: string,
  opts: { response_format?: string; speed?: number } = {},
): Promise<{ blob: Blob; contentType: string }> {
  const res = await fetch(`${speachesBaseUrl}/v1/audio/speech`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      input,
      model,
      voice,
      response_format: opts.response_format ?? 'mp3',
      speed: opts.speed ?? 1,
    }),
  })
  if (!res.ok) await parseError(res)
  const buf = await res.arrayBuffer()
  const contentType = res.headers.get('content-type') ?? 'audio/mpeg'
  return { blob: new Blob([buf], { type: contentType }), contentType }
}

/**
 * Build the WebSocket URL for the Speaches realtime (transcription-only) API.
 *
 * In prod the browser connects to the same origin through Caddy
 * (`wss://<origin>/v1/realtime?...`), so we only need an absolute URL there.
 * In dev we point directly at the Speaches server; the dev server function
 * passes the browser the right host.
 */
export function realtimeWsUrl(opts: {
  model: string
  language?: string
}): string {
  const params = new URLSearchParams({
    model: opts.model,
    intent: 'transcription',
  })
  if (opts.language) params.set('language', opts.language)
  return `${speachesBaseUrl.replace(/^http/, 'ws')}/v1/realtime?${params}`
}
