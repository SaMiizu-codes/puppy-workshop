// the user's open files: one tab each. What is shown (names, unsaved dots, bars)
// is React state; each tab's CodeMirror state lives in `docs` instead, so
// typing never re-renders the window. Everything goes through the editor's
// own calls in main (files/project-editor.js); nothing here reaches the puppy.
//
// While the Files view shows, the open file is checked every few seconds: a
// file changed elsewhere (by the puppy, say) simply reloads if she hasn't changed
// it, and otherwise a bar offers "Reload" or "Keep mine". Saves check too.
import { useCallback, useEffect, useRef, useState } from 'react'
import { answerOf as ask, isWithin, movedPath, sameItem } from '../../editor-view.js'
import { editorState } from './editor-setup.js'

const CHECK_EVERY_MS = 3000

export function useEditorTabs(projectId, visible) {
  const [tabs, setTabs] = useState([]) // { id, path, status, problem, note, dirty, conflict, format, generation, saving }
  const [activeId, setActiveId] = useState(null)
  const [jumpSeq, setJumpSeq] = useState(0)
  const docs = useRef(new Map()) // tab id -> { state, saved (the text as last opened or saved), scrollTop }
  const jumps = useRef(new Map()) // tab id -> the line to show once it is ready
  const tabsNow = useRef(tabs)
  tabsNow.current = tabs
  const nextId = useRef(0)
  const checking = useRef(false)

  const tabOf = (id) => tabsNow.current.find((tab) => tab.id === id)
  const update = useCallback((id, change) => {
    setTabs((old) => old.map((tab) => (tab.id === id ? { ...tab, ...(typeof change === 'function' ? change(tab) : change) } : tab)))
  }, [])
  const isDirty = (id) => {
    const doc = docs.current.get(id)
    return Boolean(doc) && !doc.state.doc.eq(doc.saved)
  }

  const save = useCallback(
    async (id) => {
      const tab = tabOf(id)
      const doc = docs.current.get(id)
      if (!tab || !doc || tab.status !== 'ready' || tab.saving) return
      const text = doc.state.doc
      update(id, { saving: true, note: null })
      try {
        const answer = await ask(() => window.workshop.editorSave(projectId, tab.path, text.toString(), tab.format))
        if (!answer.saved) return update(id, { saving: false, conflict: answer.conflict })
        doc.saved = text
        update(id, (now) => ({ saving: false, conflict: null, dirty: isDirty(id), format: { ...now.format, version: answer.version } }))
      } catch (error) {
        update(id, { saving: false, note: `Not saved. ${error.message}` })
      }
    },
    [projectId, update],
  )
  const saveNow = useRef(save)
  saveNow.current = save

  /** Read the file afresh into tab `id`. `quietly`: only if she has no unsaved changes (else the bar asks). */
  const load = useCallback(
    async (id, { quietly = false } = {}) => {
      const tab = tabOf(id)
      if (!tab) return
      try {
        const { file } = await ask(() => window.workshop.editorOpen(projectId, tab.path))
        if (!tabOf(id)) return // closed meanwhile
        if (quietly && isDirty(id)) return update(id, { conflict: 'changed' })
        const state = editorState(tab.path, file.text, () => saveNow.current(id))
        docs.current.set(id, { state, saved: state.doc, scrollTop: docs.current.get(id)?.scrollTop ?? 0 })
        const { eol, bom, mixed, version } = file
        update(id, (now) => ({ status: 'ready', problem: null, note: null, dirty: false, conflict: null, format: { eol, bom, mixed, version }, generation: now.generation + 1 }))
        if (jumps.current.has(id)) setJumpSeq((seq) => seq + 1)
      } catch (error) {
        if (tabOf(id)?.status === 'ready') update(id, { note: `Couldn\u2019t reload it. ${error.message}` })
        else update(id, { status: 'failed', problem: error.message })
      }
    },
    [projectId, update],
  )

  /** Open a file in a tab (or go to its tab), at `line` if given. */
  const open = useCallback(
    (relative, line = 0) => {
      const existing = tabsNow.current.find((tab) => sameItem(tab.path, relative))
      const id = existing?.id ?? ++nextId.current
      if (line > 0) jumps.current.set(id, line)
      setActiveId(id)
      if (existing) return setJumpSeq((seq) => seq + 1)
      const tab = { id, path: relative, status: 'loading', problem: null, note: null, dirty: false, conflict: null, format: null, generation: 0, saving: false }
      tabsNow.current = [...tabsNow.current, tab] // so load() finds it straight away
      setTabs((old) => [...old, tab])
      void load(id)
    },
    [load],
  )

  /** Close a tab, unsaved changes and all (the pane asks her first). */
  const close = useCallback((id) => {
    const index = tabsNow.current.findIndex((tab) => tab.id === id)
    if (index < 0) return
    const rest = tabsNow.current.filter((tab) => tab.id !== id)
    docs.current.delete(id)
    jumps.current.delete(id)
    tabsNow.current = rest
    setTabs((old) => old.filter((tab) => tab.id !== id))
    setActiveId((active) => (active === id ? (rest[Math.min(index, rest.length - 1)]?.id ?? null) : active))
  }, [])

  /** "Keep mine": her text stays, and saving will replace what is on disk now (or bring a deleted file back). */
  const keepMine = useCallback(
    async (id) => {
      const tab = tabOf(id)
      if (!tab?.format?.version) return // a conflict always comes with the version she had
      try {
        const answer = await ask(() => window.workshop.editorCheck(projectId, tab.path, tab.format.version))
        const version = answer.state === 'gone' ? null : answer.version
        update(id, (now) => ({ conflict: null, note: null, format: { ...now.format, version } }))
      } catch (error) {
        update(id, { note: error.message })
      }
    },
    [projectId, update],
  )

  /** The editor reports every change: keep the newest state, and whether it differs from what's saved. */
  const noteEdit = useCallback(
    (id, state, changed) => {
      const doc = docs.current.get(id)
      if (!doc) return
      doc.state = state
      if (!changed) return
      const dirty = isDirty(id)
      if (tabOf(id)?.dirty !== dirty) update(id, { dirty })
    },
    [update],
  )

  /** A file or folder was renamed or moved in the Files tab: its open tabs follow it. */
  const followMove = useCallback((from, to) => {
    setTabs((old) => old.map((tab) => ({ ...tab, path: movedPath(tab.path, from, to) ?? tab.path })))
  }, [])

  /** Something was moved to the Recycle Bin: its tabs close, unless they hold unsaved changes. */
  const forgetRemoved = useCallback(
    (item) => {
      for (const tab of tabsNow.current.filter((open) => isWithin(open.path, item))) {
        if (tab.dirty) update(tab.id, { conflict: 'gone' })
        else close(tab.id)
      }
    },
    [close, update],
  )

  /** The line waiting to be shown in tab `id` (once), if any. */
  const takeJump = useCallback((id) => {
    const line = jumps.current.get(id)
    jumps.current.delete(id)
    return line ?? 0
  }, [])

  // While the Files view shows: has the open file changed on disk?
  const active = tabs.find((tab) => tab.id === activeId) ?? null
  const checkActive = useCallback(async () => {
    const tab = tabOf(activeId)
    if (!tab || tab.status !== 'ready' || tab.conflict || tab.saving || !tab.format.version || checking.current) return
    checking.current = true
    try {
      const answer = await window.workshop.editorCheck(projectId, tab.path, tab.format.version)
      const now = tabOf(tab.id)
      if (!answer?.ok || !now || now.saving || now.format?.version !== tab.format.version) return
      if (answer.state === 'gone') update(tab.id, { conflict: 'gone' })
      else if (answer.state === 'changed') await load(tab.id, { quietly: true })
    } catch {
      // A check that didn't work just waits for the next one.
    } finally {
      checking.current = false
    }
  }, [activeId, projectId, load, update])
  useEffect(() => {
    if (!visible) return undefined
    void checkActive()
    const timer = setInterval(() => document.visibilityState === 'visible' && void checkActive(), CHECK_EVERY_MS)
    return () => clearInterval(timer)
  }, [visible, checkActive])

  // Closing the window with unsaved changes: Windows asks first (see main's will-prevent-unload).
  const unsaved = tabs.filter((tab) => tab.dirty).length
  useEffect(() => {
    if (unsaved === 0) return undefined
    const stay = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', stay)
    return () => window.removeEventListener('beforeunload', stay)
  }, [unsaved])

  return { tabs, active, activeId, setActiveId, docs: docs.current, jumpSeq, unsaved, open, close, save, reload: load, keepMine, noteEdit, followMove, forgetRemoved, takeJump }
}
