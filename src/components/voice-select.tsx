import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#/components/ui/select'
import type { VoiceItem } from '#/hooks/use-speaches'

interface VoiceSelectProps {
  value: string
  onChange: (id: string) => void
  voices: VoiceItem[]
  loading?: boolean
  placeholder?: string
  disabled?: boolean
  id?: string
}

/**
 * <select> backed by shadcn Select, populated dynamically from the Speaches
 * /v1/audio/voices endpoint. Shows each voice's id + language; keeps the
 * current value selectable even if it's not in the list.
 */
export function VoiceSelect({
  value,
  onChange,
  voices,
  loading,
  placeholder = 'Select voice',
  disabled,
  id,
}: VoiceSelectProps) {
  const inList = voices.some((v) => v.id === value)

  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder={loading ? 'Loading voices…' : placeholder} />
      </SelectTrigger>
      <SelectContent>
        {value && !inList ? (
          <SelectItem key={value} value={value}>
            {value}
          </SelectItem>
        ) : null}
        {voices.map((v) => (
          <SelectItem key={v.id} value={v.id}>
            {v.id} <span className="text-muted-foreground">· {v.language}</span>
          </SelectItem>
        ))}
        {voices.length === 0 && !loading && !value ? (
          <div className="px-2 py-1.5 text-xs text-muted-foreground">
            No voices found
          </div>
        ) : null}
      </SelectContent>
    </Select>
  )
}
