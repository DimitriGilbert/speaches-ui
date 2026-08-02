import { cn } from '#/lib/utils'
import { useHealth } from '#/hooks/use-speaches'

/**
 * Small status pill for the header. Green = Speaches reachable, amber = loading,
 * red = down. Polling is handled by useHealth.
 */
export function HealthBadge() {
  const health = useHealth()
  const state = health.isLoading
    ? 'loading'
    : health.data
      ? 'up'
      : 'down'

  const styles = {
    up: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 ring-emerald-500/30',
    loading:
      'bg-amber-500/15 text-amber-600 dark:text-amber-400 ring-amber-500/30',
    down: 'bg-red-500/15 text-red-600 dark:text-red-400 ring-red-500/30',
  } as const

  const label = { up: 'Speaches up', loading: 'checking', down: 'offline' }[state]

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset',
        styles[state],
      )}
      title={
        state === 'down'
          ? "Can't reach the Speaches server. Is it running?"
          : state === 'up'
            ? 'Connected to Speaches'
            : 'Checking Speaches…'
      }
    >
      <span
        className={cn(
          'size-1.5 rounded-full',
          state === 'up'
            ? 'bg-emerald-500'
            : state === 'loading'
              ? 'animate-pulse bg-amber-500'
              : 'bg-red-500',
        )}
      />
      {label}
    </span>
  )
}
