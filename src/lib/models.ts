/**
 * Pure, environment-free helpers for classifying Speaches models.
 *
 * Kept separate from lib/speaches.ts (which imports server-only env) so these
 * can be safely imported into client code without dragging SPEACHES_URL / env
 * into the client bundle.
 */
import type { SpeachesModel } from '#/lib/speaches'

/** True if a value looks like a Speaches model id for the given task. */
export function isTaskModel(
  m: SpeachesModel,
  task: 'automatic-speech-recognition' | 'text-to-speech',
): boolean {
  if (m.task === task) return true
  // Fallback heuristics when Speaches omits `task`: whisper/distil → STT,
  // kokoro/piper → TTS.
  const id = m.id.toLowerCase()
  if (task === 'automatic-speech-recognition')
    return /whisper|parakeet|distil|canary|voxrex/.test(id)
  return /kokoro|piper|xtts|speech|chatterbox/.test(id)
}

/**
 * True if a model supports voice cloning (uploading a sample as a voice).
 * Pure + environment-free so it can be imported from client code.
 */
export function isCloningModel(m: SpeachesModel): boolean {
  return /chatterbox/.test(m.id.toLowerCase())
}
