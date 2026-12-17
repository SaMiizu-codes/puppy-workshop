import { useEffect, useState } from 'react'
import { onThoughtsShown, setThoughtsShown, thoughtsShown } from './conversation-text.js'

/** The "Thoughts: folded / open / hidden" preference, remembered and shared by every chat. */
export function useThoughtsShown() {
  const [shown, setShown] = useState(thoughtsShown)
  useEffect(() => onThoughtsShown(setShown), [])
  return [shown, setThoughtsShown]
}
