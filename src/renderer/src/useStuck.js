import { useCallback, useEffect, useState } from 'react'
import { useTakingLong } from './useTakingLong.js'

/** How long Stop gets before the window offers to restart the puppy. */
export const STUCK_AFTER_MS = 6000

/**
 * Stop, with an escape hatch: if the puppy is still working a while after Stop
 * (say a helper agent froze and doesn't hear it), `stuck` turns true so the
 * window can offer "Restart the puppy". Everything resets once he's not busy.
 */
export function useStuck(busy, stop) {
  const [stopPressed, setStopPressed] = useState(false)

  useEffect(() => {
    if (!busy) setStopPressed(false)
  }, [busy])

  const stuck = useTakingLong(busy && stopPressed, STUCK_AFTER_MS)

  const pressStop = useCallback(() => {
    setStopPressed(true)
    void stop()
  }, [stop])

  return { pressStop, stopping: busy && stopPressed, stuck }
}
