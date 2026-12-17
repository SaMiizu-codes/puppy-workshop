import { useEffect, useState } from 'react'

/**
 * True once `active` has stayed true for `ms` in a row; false again as soon
 * as it isn't. For escape hatches: "this is taking a while, want to restart?"
 */
export function useTakingLong(active, ms) {
  const [long, setLong] = useState(false)

  useEffect(() => {
    setLong(false)
    if (!active) return
    const timer = setTimeout(() => setLong(true), ms)
    return () => clearTimeout(timer)
  }, [active, ms])

  return active && long
}
