import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Copy, Mic, Square, Upload, Check } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import { Textarea } from '#/components/ui/textarea'
import { Label } from '#/components/ui/label'
import { ModelSelect } from '#/components/model-select'
import { useModels, defaults } from '#/hooks/use-speaches'
import { postTranscribe } from '#/lib/client'

/**
 * Transcribe panel: record from the mic or upload a file, then POST to
 * /api/transcribe and show the resulting text with a copy button.
 */
export function TranscribePanel() {
  const models = useModels()
  const [model, setModel] = useState(defaults.sttModel ?? '')
  const [language, setLanguage] = useState('')
  const [text, setText] = useState('')
  const [copied, setCopied] = useState(false)

  // Recording state
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const mediaRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Pick a sensible default STT model once the list loads.
  useEffect(() => {
    if (!model && models.data?.stt.length) {
      setModel(models.data.stt[0]?.id ?? '')
    }
  }, [models.data?.stt, model])

  const transcribe = useMutation({
    mutationFn: (file: Blob) => {
      if (!model) throw new Error('Pick a transcription model first')
      return postTranscribe(file, model, {
        language: language || undefined,
        filename: file.type ? undefined : 'audio.wav',
      })
    },
    onSuccess: (data) => {
      setText(data.text)
      toast.success('Transcribed')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  function stopTimer() {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(stream)
      chunksRef.current = []
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        const blob = new Blob(chunksRef.current, {
          type: rec.mimeType || 'audio/webm',
        })
        if (blob.size > 0) transcribe.mutate(blob)
      }
      rec.start()
      mediaRef.current = rec
      setRecording(true)
      setElapsed(0)
      timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000)
    } catch {
      toast.error('Microphone permission denied or unavailable')
    }
  }

  function stopRecording() {
    mediaRef.current?.stop()
    mediaRef.current = null
    setRecording(false)
    stopTimer()
  }

  function onFileChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) transcribe.mutate(file)
    // allow re-selecting the same file
    e.target.value = ''
  }

  async function copyText() {
    if (!text) return
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  // Clean up on unmount.
  useEffect(() => stopTimer, [])

  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0')
  const ss = String(elapsed % 60).padStart(2, '0')

  return (
    <div className="flex flex-col gap-4">
      {/* Model + language */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="stt-model">Model</Label>
          <ModelSelect
            id="stt-model"
            value={model}
            onChange={setModel}
            models={models.data?.stt ?? []}
            loading={models.isLoading}
            placeholder="Transcription model"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="stt-lang">Language (optional)</Label>
          <input
            id="stt-lang"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            placeholder="auto"
            className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
      </div>

      {/* Record / upload controls */}
      <div className="flex flex-wrap items-center gap-2">
        {recording ? (
          <Button variant="destructive" onClick={stopRecording}>
            <Square className="size-4" /> Stop · {mm}:{ss}
          </Button>
        ) : (
          <Button onClick={startRecording} disabled={transcribe.isPending}>
            <Mic className="size-4" /> Record
          </Button>
        )}
        <Button
          variant="outline"
          onClick={() => fileInputRef.current?.click()}
          disabled={recording || transcribe.isPending}
        >
          <Upload className="size-4" /> Upload
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={onFileChosen}
        />
        {transcribe.isPending ? (
          <span className="text-sm text-muted-foreground">Transcribing…</span>
        ) : null}
      </div>

      {recording ? (
        <div className="flex items-center gap-3 rounded-md border border-red-500/30 bg-red-500/5 p-3">
          <span className="size-2.5 animate-pulse rounded-full bg-red-500" />
          <span className="text-sm font-medium">Recording…</span>
        </div>
      ) : null}

      {/* Result */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="stt-result">Transcript</Label>
          <Button
            variant="ghost"
            size="sm"
            onClick={copyText}
            disabled={!text}
            className="h-7"
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <Textarea
          id="stt-result"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Transcribed text will appear here…"
          className="min-h-32"
        />
      </div>
    </div>
  )
}
