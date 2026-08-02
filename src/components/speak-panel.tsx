import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Download, Upload, Volume2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Textarea } from '#/components/ui/textarea'
import { Label } from '#/components/ui/label'
import { ModelSelect } from '#/components/model-select'
import { VoiceSelect } from '#/components/voice-select'
import { useModels } from '#/hooks/use-speaches'
import { postSpeak, registerVoice } from '#/lib/client'
import { isCloningModel } from '#/lib/models'

export function SpeakPanel() {
  const queryClient = useQueryClient()
  const models = useModels()
  const [model, setModel] = useState('')
  const [voice, setVoice] = useState('')
  const [input, setInput] = useState('')

  // Voice-clone upload form state (only used when canClone).
  const [voiceName, setVoiceName] = useState('')
  const [selectedSample, setSelectedSample] = useState<File | null>(null)
  const sampleInputRef = useRef<HTMLInputElement>(null)

  const audioUrlRef = useRef<string | null>(null)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)

  // Voices belong to a *model* — derive them from the selected model's own
  // voices[] (sourced from /v1/models), NOT a flat global list. This keeps
  // Kokoro voices from showing under Piper and vice-versa.
  const ttsModels = models.data?.tts ?? []
  const selectedModel = useMemo(
    () => ttsModels.find((m) => m.id === model),
    [ttsModels, model],
  )
  const voices = selectedModel?.voices ?? []
  const canClone = selectedModel ? isCloningModel(selectedModel) : false

  // Pick a sensible default TTS model once the list loads.
  useEffect(() => {
    if (!model && ttsModels.length) {
      setModel(ttsModels[0]?.id ?? '')
    }
  }, [ttsModels, model])

  // When the model changes, reset the voice to that model's first voice (the
  // previous voice is almost certainly invalid for the new model).
  useEffect(() => {
    const first = voices[0]?.id ?? ''
    setVoice((current) => (voices.some((v) => v.id === current) ? current : first))
  }, [model])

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

  const uploadVoice = useMutation({
    mutationFn: () => {
      if (!selectedSample) throw new Error('Choose a sample file first')
      if (!voiceName.trim()) throw new Error('Give the voice a name first')
      return registerVoice(voiceName.trim(), selectedSample)
    },
    onSuccess: () => {
      toast.success('Voice added')
      setVoiceName('')
      setSelectedSample(null)
      if (sampleInputRef.current) sampleInputRef.current.value = ''
      // Refetch /v1/models so the new clone voice appears under the model.
      void queryClient.invalidateQueries({ queryKey: ['models'] })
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
            models={ttsModels}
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
            loading={models.isLoading}
            placeholder="Voice"
          />
        </div>
      </div>

      {/* Voice clone sample upload (cloning-capable models only) */}
      {canClone ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tts-clone-name">Add voice from sample</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id="tts-clone-name"
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
              placeholder="Voice name (lowercase, e.g. my-voice)"
              className="min-w-40 flex-1"
            />
            <input
              ref={sampleInputRef}
              type="file"
              accept="audio/wav,.wav"
              onChange={(e) => setSelectedSample(e.target.files?.[0] ?? null)}
              className="text-sm text-muted-foreground file:mr-2 file:rounded-md file:border file:border-input file:bg-transparent file:px-2 file:py-1"
            />
            <Button
              onClick={() => uploadVoice.mutate()}
              disabled={
                uploadVoice.isPending || !selectedSample || !voiceName.trim()
              }
            >
              <Upload className="size-4" />
              {uploadVoice.isPending ? 'Adding…' : 'Add voice'}
            </Button>
          </div>
        </div>
      ) : null}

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
