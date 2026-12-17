import { useCallback, useMemo, useRef, useState } from 'react'
import { MAX_DROPS } from '../../shared/drops.js'
import { PICTURE_TYPES } from '../../shared/pictures.js'

const hasFiles = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files')
const nameOf = (full) => full.split(/[\\/]/).filter(Boolean).at(-1) ?? full

/**
 * Files and folders dropped onto the chat, waiting to go with the user's next
 * message ({ key, path, name } each), like dropping them into her terminal.
 * Pictures still join the message as pictures (see usePictures) when Code
 * Puppy takes them; everything else is a dropped item, which main checks
 * again and the puppy may then read in that chat. `dropZone` goes on the element
 * things can be dropped onto.
 */
export function useDrops({ pictures }) {
  const [drops, setDrops] = useState([])
  const [problem, setProblem] = useState('')
  const [dragging, setDragging] = useState(false)
  const latest = useRef(drops)
  latest.current = drops
  const nextKey = useRef(1)

  const add = useCallback(async (files) => {
    setProblem('')
    // Only the preload can see where a dropped file lives (and tells main it was really dropped).
    const paths = await window.workshop.dropFiles(files)
    const known = new Set(latest.current.map((drop) => drop.path.toLowerCase()))
    const fresh = paths.filter((full) => !known.has(full.toLowerCase()))
    const room = MAX_DROPS - latest.current.length
    if (fresh.length > room) setProblem(`Up to ${MAX_DROPS} files and folders can go with one message.`)
    const added = fresh.slice(0, Math.max(0, room)).map((full) => ({ key: nextKey.current++, path: full, name: nameOf(full) }))
    const kept = [...latest.current, ...added]
    latest.current = kept
    setDrops(kept)
  }, [])

  const remove = useCallback((key) => {
    setProblem('')
    setDrops((current) => current.filter((drop) => drop.key !== key))
  }, [])

  const clear = useCallback(() => {
    setProblem('')
    setDrops([])
  }, [])

  const dropZone = useMemo(
    () => ({
      onDragOver: (event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        setDragging(true)
      },
      onDragLeave: (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false)
      },
      onDrop: (event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        setDragging(false)
        const files = [...event.dataTransfer.files]
        const isPicture = (file) => pictures.enabled && Boolean(PICTURE_TYPES[file.type])
        void pictures.add(files.filter(isPicture))
        const others = files.filter((file) => !isPicture(file))
        if (others.length) void add(others)
      },
    }),
    [pictures, add],
  )

  return { drops, problem, dragging, add, remove, clear, dropZone }
}
