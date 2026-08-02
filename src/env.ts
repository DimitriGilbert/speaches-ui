import { createEnv } from '@t3-oss/env-core'
import { z } from 'zod'

/**
 * Environment variables.
 *
 * Server-only vars (SPEACHES_URL, default models) are read from `process.env`
 * and never bundled into the client. Client vars must be prefixed with `VITE_`.
 *
 * On the server (api proxy routes) we read `env.SPEACHES_URL`; on the client we
 * use `env.VITE_APP_TITLE`.
 */
export const env = createEnv({
  server: {
    /**
     * Base URL of the Speaches server as reachable from the UI's server
     * runtime. In prod (deploy/ stack) this is the compose service name, e.g.
     * http://speaches:8000. In dev it's whatever .env sets.
     */
    SPEACHES_URL: z.string().url().default('http://localhost:8000'),

    // Optional UI-side default model/voice preselections.
    DEFAULT_STT_MODEL: z.string().optional(),
    DEFAULT_TTS_MODEL: z.string().optional(),
    DEFAULT_TTS_VOICE: z.string().optional(),
  },

  clientPrefix: 'VITE_',
  client: {
    VITE_APP_TITLE: z.string().min(1).default('Speaches'),
  },

  // Merge both env sources: process.env holds server vars, import.meta.env the
  // VITE_-prefixed client vars. Both are present on the server; only the latter
  // is statically replaced in the client bundle.
  runtimeEnv: {
    SPEACHES_URL: process.env.SPEACHES_URL,
    DEFAULT_STT_MODEL: process.env.DEFAULT_STT_MODEL,
    DEFAULT_TTS_MODEL: process.env.DEFAULT_TTS_MODEL,
    DEFAULT_TTS_VOICE: process.env.DEFAULT_TTS_VOICE,
    VITE_APP_TITLE: import.meta.env.VITE_APP_TITLE,
  },

  emptyStringAsUndefined: true,
})

/** Base URL of the Speaches server, without a trailing slash. */
export const speachesBaseUrl = env.SPEACHES_URL.replace(/\/$/, '')

/** Default model/voice ids, used as initial UI selections when present. */
export const defaultSttModel = env.DEFAULT_STT_MODEL
export const defaultTtsModel = env.DEFAULT_TTS_MODEL
export const defaultTtsVoice = env.DEFAULT_TTS_VOICE
