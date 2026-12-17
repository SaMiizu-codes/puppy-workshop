import { useCallback, useMemo, useRef, useState } from 'react'
import { MAX_PICTURES } from '../../shared/pictures.js'
import { preparePicture } from './picture-prep.js'

/**
 * The pictures waiting to go with the user's next message ({ key, name, bytes,
 * url } each), added by picking, pasting or dropping them (dropping: see
 * useDrops). `enabled`: Code Puppy takes pictures (its handshake says so).
 */
export function usePictures({ enabled }) {
  const [pictures, setPictures] = useState([])
  const [problem, setProblem] = useState('')
  const latest = useRef(pictures)
  latest.current = pictures
  const nextKey = useRef(1)

  const add = useCallback(
    async (files) => {
      const chosen = [...files]
      if (!enabled || chosen.length === 0) return
      setProblem('')
      const ready = []
      for (const file of chosen) {
        try {
          ready.push({ key: nextKey.current++, ...(await preparePicture(file)) })
        } catch (error) {
          setProblem(error.message)
        }
      }
      const room = MAX_PICTURES - latest.current.length
      if (ready.length > room) setProblem(`Up to ${MAX_PICTURES} pictures can go with one message.`)
      const kept = [...latest.current, ...ready.slice(0, Math.max(0, room))]
      latest.current = kept
      setPictures(kept)
    },
    [enabled],
  )

  const remove = useCallback((key) => {
    setProblem('')
    setPictures((current) => current.filter((picture) => picture.key !== key))
  }, [])

  const clear = useCallback(() => {
    setProblem('')
    setPictures([])
  }, [])

  // One object while nothing changes, so hooks that use it (useDrops) stay steady.
  return useMemo(() => ({ pictures, problem, enabled, add, remove, clear }), [pictures, problem, enabled, add, remove, clear])
}
