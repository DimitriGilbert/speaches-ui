import { useEffect, useRef, useState } from 'react'
import { Copy, Mic, Square, Check } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button'
import { Label } from '#/components/ui/label'
import { ModelSelect } from '#/components/model-select'
import { useModels, defaults } from '#/hooks/use-speaches'
import { fetchRealtimeUrl } from '#/lib/client'

/**
 * Live transcription panel.
 *
 * Opens a WebSocket to Speaches' OpenAI-compatible Realtime API in
 * transcription-only mode (intent=transcription), streams mic audio, and
 * appends transcript deltas as they arrive. The ws URL is resolved through our
 * /api/realtime-url proxy so the browser doesn't need to know whether it's in
 * dev (direct to Speaches) or prod (same-origin through Caddy).
 *
 * Event protocol (subset we care about):
 *   conversation.item.input_audio_transcription.delta  → partial text
 *   conversation.item.input_audio_transcription.completed → finalize utterance
 */
export function LivePanel() {
  const models = useModels()
  const [model, setModel] = useState(defaults.sttModel ?? '')
  const [language, setLanguage] = useState('')
  const [transcript, setTranscript] = useState('')
  const [partial, setPartial] = useState('')
  const [copied, setCopied] = useState(false)
  const [live, setLive] = useState(false)

  const wsRef = useRef<WebSocket | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const partialRef = useRef('')

  useEffect(() => {
    if (!model && models.data?.stt.length) {
      setModel(models.data.stt[0]?.id ?? '')
    }
  }, [models.data?.stt, model])

  async function start() {
    if (!model) {
      toast.error('Pick a transcription model first')
      return
    }
    try {
      const wsUrl = await fetchRealtimeUrl(model, language || undefined)
      const ws = new WebSocket(wsUrl)
      wsRef.current = ws

      ws.onopen = async () => {
        // Grab the mic and stream 24kHz mono PCM16, as the Realtime API expects.
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
          },
        })
        streamRef.current = stream
        const audioCtx = new AudioContext({ sampleRate: 24000 })
        ctxRef.current = audioCtx
        const source = audioCtx.createMediaStreamSource(stream)
        // ScriptProcessorNode is deprecated but the simplest cross-browser way
        // to get raw PCM for this prototype.
        const processor = audioCtx.createScriptProcessor(4096, 1, 1)
        processorRef.current = processor
        processor.onaudioprocess = (e) => {
          if (ws.readyState !== WebSocket.OPEN) return
          const input = e.inputBuffer.getChannelData(0)
          // float32 → int16 PCM
          const pcm16 = float32ToInt16(input)
          // Slice to a fresh ArrayBuffer so ws.send gets a BufferSource even
          // when the underlying buffer is typed as SharedArrayBuffer.
          ws.send(pcm16.slice().buffer)
        }
        source.connect(processor)
        processor.connect(audioCtx.destination)
        setLive(true)
        toast.success('Listening…')
      }

      ws.onmessage = (event) => {
        // Ignore binary frames; we only care about JSON events.
        if (typeof event.data !== 'string') return
        let msg: { type?: string; delta?: string; transcript?: string }
        try {
          msg = JSON.parse(event.data)
        } catch {
          return
        }
        if (
          msg.type === 'conversation.item.input_audio_transcription.delta' &&
          msg.delta
        ) {
          partialRef.current += msg.delta
          setPartial(partialRef.current)
        } else if (
          msg.type ===
            'conversation.item.input_audio_transcription.completed' &&
          msg.transcript
        ) {
          setTranscript((prev) =>
            (prev + (prev ? ' ' : '') + partialRef.current + (partialRef.current ? ' ' : '') + msg.transcript!).trim(),
          )
          partialRef.current = ''
          setPartial('')
        }
      }

      ws.onerror = () => {
        toast.error('Realtime connection error')
        stop()
      }
      ws.onclose = () => setLive(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to start')
    }
  }

  function stop() {
    processorRef.current?.disconnect()
    processorRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    ctxRef.current?.close().catch(() => {})
    ctxRef.current = null
    wsRef.current?.close()
    wsRef.current = null
    // fold any remaining partial into the transcript
    if (partialRef.current) {
      setTranscript((prev) => (prev + ' ' + partialRef.current).trim())
      partialRef.current = ''
      setPartial('')
    }
    setLive(false)
  }

  useEffect(() => () => stop(), [])

  async function copyText() {
    if (!transcript) return
    await navigator.clipboard.writeText(transcript)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="live-model">Model</Label>
          <ModelSelect
            id="live-model"
            value={model}
            onChange={setModel}
            models={models.data?.stt ?? []}
            loading={models.isLoading}
            disabled={live}
            placeholder="Transcription model"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="live-lang">Language (optional)</Label>
          <input
            id="live-lang"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            disabled={live}
            placeholder="auto"
            className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
          />
        </div>
      </div>

      <div className="flex items-center gap-2">
        {live ? (
          <Button variant="destructive" onClick={stop}>
            <Square className="size-4" /> Stop
          </Button>
        ) : (
          <Button onClick={start}>
            <Mic className="size-4" /> Start listening
          </Button>
        )}
        {live ? (
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="size-2 animate-pulse rounded-full bg-red-500" />
            live
          </span>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="live-result">Live transcript</Label>
          <Button
            variant="ghost"
            size="sm"
            onClick={copyText}
            disabled={!transcript}
            className="h-7"
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <div className="min-h-32 rounded-md border border-input bg-muted/30 p-3 text-sm">
          <span>{transcript ? transcript + ' ' : ''}</span>
          <span className="text-muted-foreground">{partial}</span>
          {!transcript && !partial ? (
            <span className="text-muted-foreground">
              Transcript appears here as you speak…
            </span>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">
          Best on GPU. In transcription-only mode, Speaches returns text without
          generating AI responses.
        </p>
      </div>
    </div>
  )
}

/** Convert Float32 PCM samples to Int16 PCM. */
function float32ToInt16(float32: Float32Array): Int16Array {
  const out = new Int16Array(float32.length)
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]))
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  return out
}
