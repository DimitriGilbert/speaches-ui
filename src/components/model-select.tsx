import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#/components/ui/select'
import type { ModelListItem } from '#/hooks/use-speaches'

interface ModelSelectProps {
  value: string
  onChange: (id: string) => void
  models: ModelListItem[]
  loading?: boolean
  /** Placeholder shown while loading or when empty. */
  placeholder?: string
  disabled?: boolean
  id?: string
}

/**
 * <select> backed by shadcn Select, populated from the Speaches model list.
 * Falls back to a free-text <input> feel by always allowing the current value
 * even if it's not in the list (e.g. an env default not yet downloaded).
 */
export function ModelSelect({
  value,
  onChange,
  models,
  loading,
  placeholder = 'Select model',
  disabled,
  id,
}: ModelSelectProps) {
  const inList = models.some((m) => m.id === value)

  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder={loading ? 'Loading models…' : placeholder} />
      </SelectTrigger>
      <SelectContent>
        {/* Always show the current value, even if not (yet) in the list. */}
        {value && !inList ? (
          <SelectItem key={value} value={value}>
            {value}
          </SelectItem>
        ) : null}
        {models.map((m) => (
          <SelectItem key={m.id} value={m.id}>
            {m.id}
          </SelectItem>
        ))}
        {models.length === 0 && !loading && !value ? (
          <div className="px-2 py-1.5 text-xs text-muted-foreground">
            No models found
          </div>
        ) : null}
      </SelectContent>
    </Select>
  )
}
