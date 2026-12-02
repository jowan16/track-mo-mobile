import { useEffect, useRef } from 'react'

const DEFAULT_MESSAGE_DURATION = 5_000

function hasMessage(value: unknown): boolean {
  if (typeof value === 'string') return value.length > 0
  if (Array.isArray(value)) return value.some(hasMessage)
  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some(hasMessage)
  }
  return false
}

/**
 * Automatically clears visible authentication feedback after 5 seconds.
 * Effect cleanup cancels stale timers on updates and unmounts; the callback
 * ref keeps the timer independent from render-created setter functions.
 */
export function useAutoDismiss<T>(
  value: T,
  clear: () => void,
  duration = DEFAULT_MESSAGE_DURATION,
) {
  const clearRef = useRef(clear)

  useEffect(() => {
    clearRef.current = clear
  }, [clear])

  useEffect(() => {
    if (!hasMessage(value)) return

    const timer = setTimeout(() => clearRef.current(), duration)
    return () => clearTimeout(timer)
  }, [value, duration])
}
