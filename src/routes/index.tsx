import { createFileRoute } from '@tanstack/react-router'
import { Mic, Volume2, AudioLines } from 'lucide-react'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { HealthBadge } from '#/components/health-badge'
import { TranscribePanel } from '#/components/transcribe-panel'
import { SpeakPanel } from '#/components/speak-panel'
import { LivePanel } from '#/components/live-panel'

export const Route = createFileRoute('/')({ component: Home })

function Home() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6">
      {/* Header */}
      <header className="mb-6 flex items-center justify-between gap-3">
        <div className="flex flex-col">
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <AudioLines className="size-6 text-primary" />
            Speaches
          </h1>
          <p className="text-sm text-muted-foreground">
            Self-hosted speech to text &amp; text to speech.
          </p>
        </div>
        <HealthBadge />
      </header>

      {/* Tabs: the three features */}
      <Tabs defaultValue="transcribe" className="w-full">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="transcribe">
            <Mic className="size-4" />
            <span className="hidden sm:inline">Transcribe</span>
          </TabsTrigger>
          <TabsTrigger value="speak">
            <Volume2 className="size-4" />
            <span className="hidden sm:inline">Speak</span>
          </TabsTrigger>
          <TabsTrigger value="live">
            <AudioLines className="size-4" />
            <span className="hidden sm:inline">Live</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="transcribe" className="mt-4">
          <TranscribePanel />
        </TabsContent>
        <TabsContent value="speak" className="mt-4">
          <SpeakPanel />
        </TabsContent>
        <TabsContent value="live" className="mt-4">
          <LivePanel />
        </TabsContent>
      </Tabs>
    </div>
  )
}
