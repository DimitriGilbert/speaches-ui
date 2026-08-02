/**
 * React Query hooks for Speaches status + models.
 *
 * These run against our same-origin /api/* proxy routes. The health badge
 * polls every 10s; models are fetched once and cached (manually refetchable).
 */
import { useQuery } from '@tanstack/react-query'
import {
  fetchHealth,
  fetchModels
  
} from '#/lib/client'
import type {ModelListItem} from '#/lib/client';
import { isTaskModel } from '#/lib/speaches'
import { defaultSttModel, defaultTtsModel, defaultTtsVoice } from '#/env'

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

/** Default model/voice ids from env, used as initial selections. */
export const defaults = {
  sttModel: defaultSttModel,
  ttsModel: defaultTtsModel,
  ttsVoice: defaultTtsVoice,
}

export type { ModelListItem }
