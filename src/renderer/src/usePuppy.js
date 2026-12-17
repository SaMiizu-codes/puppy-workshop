import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import { TURN_SETTLED } from '../../shared/channels.js'
import { askMain } from './ask-main.js'
import {
  chatReducer,
  conversationIdOf,
  hasPage,
  initialChatState,
  isDraft,
  listFor,
  listProblemFor,
  openKeyFor,
  pageFor,
} from './chat-state.js'
import { settleWatcher } from './turn-settle.js'

const STATUS_RECHECK_MS = 3000
// Listing chats only reads the Workshop's own index (milliseconds), and is safe to repeat.
const LIST_TIMEOUT_MS = 15_000
const LIST_TROUBLE = 'Your saved chats couldn’t be found just now. Please try again.'
const OPEN_TROUBLE = 'This chat couldn’t be opened just now. Please try again in a moment.'
/** How Code Puppy's model or agent is switched in main, and what to say if it can't be. */
const SETTINGS = Object.freeze({
  model: { save: (...args) => window.workshop.setChatModel(...args), trouble: 'Code Puppy couldn\u2019t switch models just now. Nothing was changed.' },
  agent: { save: (...args) => window.workshop.setChatAgent(...args), trouble: 'Code Puppy couldn\u2019t switch agents just now. Nothing was changed.' },
})

/** React glue between the chat reducer and the `window.workshop` preload bridge. */
export function usePuppy() {
  const [state, dispatch] = useReducer(chatReducer, initialChatState)
  const latest = useRef(state)
  latest.current = state
  const settled = useRef(null)
  settled.current ??= settleWatcher()

  /** Ask main to send, then close the bubble only once every word of the reply is in. */
  const sendAndSettle = useCallback(async (sending) => {
    const before = settled.current.seen
    const result = await sending()
    await settled.current.after(before)
    return result
  }, [])

  const syncStatus = useCallback(() => {
    window.workshop.getState().then((connection) => dispatch({ type: 'status', payload: connection }))
  }, [])

  useEffect(() => {
    const unsubscribe = window.workshop.onEvent((event) => (event.type === TURN_SETTLED ? settled.current.mark() : dispatch(event)))
    syncStatus()
    askMain(() => window.workshop.getWorkload(), { fallback: '' }).then((answer) => answer.ok && dispatch({ type: 'workload', payload: answer.workload }))
    return unsubscribe
  }, [syncStatus])

  // Seen once on a first launch: main was ready but the window stayed on "Waking up..."
  // (an old answer landing after the newer event). While waking, check again now and then.
  const waking = state.connection.status === 'starting'
  useEffect(() => {
    if (!waking) return
    const timer = setInterval(syncStatus, STATUS_RECHECK_MS)
    return () => clearInterval(timer)
  }, [waking, syncStatus])

  /**
   * Fetch a project's saved chats; the first visit shows the newest one (or a
   * new chat). If they can't be fetched (or the answer never comes), the
   * screen says so with "Try again" (which calls this again), instead of
   * showing "No saved chats yet" or waiting forever.
   */
  const enterProject = useCallback(async (projectId) => {
    dispatch({ type: 'conversations-listing', payload: { projectId } })
    const result = await askMain(() => window.workshop.listConversations(projectId), {
      fallback: LIST_TROUBLE,
      timeoutMs: LIST_TIMEOUT_MS,
    })
    if (!result.ok) {
      dispatch({ type: 'conversations-list-failed', payload: { projectId, error: result.message || LIST_TROUBLE } })
      return
    }
    const { conversations } = result
    dispatch({ type: 'conversations-listed', payload: { projectId, conversations } })
    if (openKeyFor(latest.current, projectId)) return
    dispatch(
      conversations.length
        ? { type: 'conversation-shown', payload: { projectId, key: conversations[0].id } }
        : { type: 'new-chat', payload: { projectId } },
    )
  }, [])

  const showConversation = useCallback((projectId, key) => {
    dispatch({ type: 'conversation-shown', payload: { projectId, key } })
  }, [])

  const newChat = useCallback((projectId) => dispatch({ type: 'new-chat', payload: { projectId } }), [])

  /**
   * Ask Code Puppy for a saved chat's messages. A broken call shows "Try
   * again". No time limit: a second re-open racing a slow first one could
   * mix their replays up, so a slow one is ended by restarting the puppy instead
   * (the chat screen offers that after a while).
   */
  const loadConversation = useCallback(async (projectId, key) => {
    dispatch({ type: 'conversation-loading', payload: { key } })
    const result = await askMain(() => window.workshop.openConversation(projectId, key), { fallback: OPEN_TROUBLE })
    dispatch(
      result.ok
        ? {
            type: 'conversation-loaded',
            payload: { key, messages: result.messages, problem: result.problem, stopped: result.conversation.stopped },
          }
        : { type: 'conversation-load-failed', payload: { key, error: result.message } },
    )
  }, [])

  /**
   * Send into whichever chat is showing in this project, with any pictures
   * ({ key, name, bytes, url } each; see usePictures) and dropped items
   * ({ key, path, name } each; see useDrops).
   */
  const send = useCallback(async (projectId, text, pictures = [], drops = []) => {
    const key = openKeyFor(latest.current, projectId)
    if (!key) return
    const shown = pictures.map(({ key: pictureKey, name, url }) => ({ key: pictureKey, name, url }))
    const dropped = drops.map(({ key: dropKey, name }) => ({ key: dropKey, name }))
    dispatch({ type: 'user-sent', payload: { projectId, key, text, pictures: shown, dropped } })
    const extras = { pictures: pictures.map((picture) => picture.bytes), drops: drops.map((drop) => drop.path) }
    const result = await sendAndSettle(() => window.workshop.sendMessage(projectId, conversationIdOf(key), text, extras))
    dispatch(result.ok ? { type: 'turn-finished', payload: result } : { type: 'turn-failed', payload: result })
  }, [sendAndSettle])

  /**
   * Change Code Puppy's model or agent (`setting`), the native way: typed into
   * the chat being looked at (or Code Puppy's default session for a new chat).
   * Global in Code Puppy. Returns { current, problem }.
   */
  const chooseSetting = useCallback(async (projectId, setting, value) => {
    const key = openKeyFor(latest.current, projectId)
    const { save, trouble } = SETTINGS[setting]
    const result = await askMain(() => save(projectId, key && !isDraft(key) ? key : null, value), { fallback: trouble })
    return result.ok ? { current: result.current ?? value, problem: '' } : { current: null, problem: result.message || trouble }
  }, [])

  // ---------- managing saved chats (main says what changed with a 'conversation-saved' or -removed event) ----------
  const manage = useCallback(async (call, trouble) => {
    const result = await askMain(call, { fallback: trouble })
    return result.ok ? { ...result, problem: '' } : { problem: result.message || trouble }
  }, [])
  const renameChat = useCallback(
    (projectId, id, title) => manage(() => window.workshop.renameConversation(projectId, id, title), 'That chat couldn\u2019t be renamed just now.'),
    [manage],
  )
  const forkChat = useCallback(
    (projectId, id) => manage(() => window.workshop.forkConversation(projectId, id), 'That chat couldn\u2019t be forked just now.'),
    [manage],
  )
  const archiveChat = useCallback(
    (projectId, id, archived) => manage(() => window.workshop.archiveConversation(projectId, id, archived), 'That chat couldn\u2019t be archived just now.'),
    [manage],
  )
  const deleteChat = useCallback(
    (projectId, id) => manage(() => window.workshop.deleteConversation(projectId, id), 'That chat couldn\u2019t be deleted just now.'),
    [manage],
  )
  /** Chats matching `query` (titles, and the words Code Puppy finds), archived ones included. */
  const searchChats = useCallback(
    (projectId, query, archived = false) =>
      manage(
        () => (query.trim() ? window.workshop.searchConversations(projectId, query) : window.workshop.listConversations(projectId, archived)),
        'Searching didn\u2019t work just now.',
      ),
    [manage],
  )
  /** Continue an old Workshop chat in Code Puppy 1.0, then show it again as it is now. */
  const continueLegacy = useCallback(
    async (projectId, key) => {
      dispatch({ type: 'conversation-loading', payload: { key } })
      const result = await askMain(() => window.workshop.continueLegacy(projectId, key), { fallback: OPEN_TROUBLE })
      if (result.ok) {
        dispatch({ type: 'conversation-loaded', payload: { key, messages: result.messages, problem: result.problem, stopped: result.conversation.stopped } })
        return ''
      }
      await loadConversation(projectId, key) // back to the read-only view, with the reason shown
      return result.message || OPEN_TROUBLE
    },
    [loadConversation],
  )

  /** Code Puppy's completions for what's typed (slash commands and their arguments). */
  const complete = useCallback(async (projectId, text) => {
    const key = openKeyFor(latest.current, projectId)
    const result = await askMain(() => window.workshop.complete(key && !isDraft(key) ? key : null, text), { fallback: '' })
    return result.ok ? result.completions : []
  }, [])

  const chats = useMemo(
    () => ({
      list: (projectId) => listFor(state, projectId),
      listProblem: (projectId) => listProblemFor(state, projectId),
      openKey: (projectId) => openKeyFor(state, projectId),
      page: (key) => pageFor(state, key),
      isLoaded: (key) => hasPage(state, key),
      usage: (key) => state.usage[key] ?? null,
    }),
    [state],
  )

  return {
    connection: state.connection,
    permissions: state.permissions,
    turn: state.turn,
    workload: state.workload,
    chats,
    enterProject,
    showConversation,
    newChat,
    loadConversation,
    send,
    chooseSetting,
    complete,
    renameChat,
    forkChat,
    archiveChat,
    deleteChat,
    searchChats,
    continueLegacy,
    stop: window.workshop.stop,
    answerPermission: window.workshop.answerPermission,
    reconnect: window.workshop.reconnect,
  }
}
