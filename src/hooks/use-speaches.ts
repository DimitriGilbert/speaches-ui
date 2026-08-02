/**
 * React Query hooks for Speaches status + models.
 *
 * These run against our same-origin /api/* proxy routes. The health badge
 * polls every 10s; models are fetched once and cached (manually refetchable).
 *
 * Voices are NOT fetched separately — each TTS model in /v1/models carries its
 * own `voices[]`, so the UI derives the voice list from the selected model.
 */
import { useQuery } from '@tanstack/react-query'
import { fetchHealth, fetchModels } from '#/lib/client'
import type { ModelListItem, VoiceItem } from '#/lib/client'
import { isTaskModel } from '#/lib/models'

/** Server health, polled every 10s for the header badge. */
export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => fetchHealth(signal),
    refetchInterval: 10_000,
    refetchOnWindowFocus: true,
    retry: 1,
    // { ok: false } is a valid state (server down), not an error.
    select: (data) => Boolean(data.ok),
  })
}

/** Available models, split by task. */
export function useModels() {
  return useQuery({
    queryKey: ['models'],
    queryFn: ({ signal }) => fetchModels(signal),
    staleTime: 5 * 60_000,
    retry: 1,
    select: (data) => {
      const all = data.data
      const stt = all.filter((m) => isTaskModel(m, 'automatic-speech-recognition'))
      const tts = all.filter((m) => isTaskModel(m, 'text-to-speech'))
      return { stt, tts, all }
    },
  })
}

export type { ModelListItem, VoiceItem }
