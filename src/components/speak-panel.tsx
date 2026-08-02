import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Download, Volume2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import { Textarea } from '#/components/ui/textarea'
import { Label } from '#/components/ui/label'
import { ModelSelect } from '#/components/model-select'
import { VoiceSelect } from '#/components/voice-select'
import { useModels, useVoices } from '#/hooks/use-speaches'
import { postSpeak } from '#/lib/client'

export function SpeakPanel() {
  const models = useModels()
  const voicesQuery = useVoices()
  const voices = voicesQuery.data ?? []
  const [model, setModel] = useState('')
  const [voice, setVoice] = useState('')
  const [input, setInput] = useState('')

  const audioUrlRef = useRef<string | null>(null)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)

  // Pick a sensible default TTS model + voice once the lists load.
  useEffect(() => {
    if (!model && models.data?.tts.length) {
      setModel(models.data.tts[0]?.id ?? '')
    }
  }, [models.data?.tts, model])

  useEffect(() => {
    if (!voice && voices.length) {
      setVoice(voices[0]?.id ?? '')
    }
  }, [voices, voice])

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
          <VoiceSelect
            id="tts-voice"
            value={voice}
            onChange={setVoice}
            voices={voices}
            loading={voicesQuery.isLoading}
            placeholder="Voice"
          />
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
