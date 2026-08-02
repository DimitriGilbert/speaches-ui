import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Download, Volume2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import { Textarea } from '#/components/ui/textarea'
import { Label } from '#/components/ui/label'
import { ModelSelect } from '#/components/model-select'
import { useModels, defaults } from '#/hooks/use-speaches'
import { postSpeak } from '#/lib/client'

/** A few well-known Kokoro voices for the picker; Speaches accepts any id. */
const COMMON_VOICES = ['af_heart', 'af_bella', 'am_adam', 'bf_emma', 'bm_george']

export function SpeakPanel() {
  const models = useModels()
  const [model, setModel] = useState(defaults.ttsModel ?? '')
  const [voice, setVoice] = useState(defaults.ttsVoice ?? 'af_heart')
  const [input, setInput] = useState('')

  const audioUrlRef = useRef<string | null>(null)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)

  // Pick a sensible default TTS model once the list loads.
  useEffect(() => {
    if (!model && models.data?.tts.length) {
      setModel(models.data.tts[0]?.id ?? '')
    }
  }, [models.data?.tts, model])

  // Revoke the previous object URL when it changes / on unmount.
  useEffect(() => {
    return () => {
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current)
    }
  }, [])

  const speak = useMutation({
    mutationFn: () => {
      if (!model) throw new Error('Pick a speech model first')
      if (!voice) throw new Error('Pick a voice first')
      if (!input.trim()) throw new Error('Enter some text first')
      return postSpeak(input, model, voice)
    },
    onSuccess: (data) => {
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = data.url
      setAudioUrl(data.url)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <div className="flex flex-col gap-4">
      {/* Text input */}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="tts-input">Text</Label>
        <Textarea
          id="tts-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type something to synthesize…"
          className="min-h-32"
        />
      </div>

      {/* Model + voice */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tts-model">Model</Label>
          <ModelSelect
            id="tts-model"
            value={model}
            onChange={setModel}
            models={models.data?.tts ?? []}
            loading={models.isLoading}
            placeholder="Speech model"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tts-voice">Voice</Label>
          <select
            id="tts-voice"
            value={voice}
            onChange={(e) => setVoice(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {COMMON_VOICES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
            {/* keep a custom voice selected even if not in the common list */}
            {voice && !COMMON_VOICES.includes(voice) ? (
              <option value={voice}>{voice}</option>
            ) : null}
          </select>
        </div>
      </div>

      {/* Generate */}
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => speak.mutate()} disabled={speak.isPending}>
          <Volume2 className="size-4" />
          {speak.isPending ? 'Generating…' : 'Generate'}
        </Button>
      </div>

      {/* Audio result */}
      {audioUrl ? (
        <div className="flex flex-col gap-2 rounded-md border border-border p-3">
          <audio src={audioUrl} controls className="w-full" />
          <a href={audioUrl} download="speaches.mp3">
            <Button variant="outline" size="sm">
              <Download className="size-3.5" /> Download
            </Button>
          </a>
        </div>
      ) : null}
    </div>
  )
}
