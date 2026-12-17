// Pure chat state: no React, no Electron, so it's easy to unit test.
//
// Every project has a list of saved chats (`lists`) and one chat showing
// (`open`). Each chat's messages live on a "page", keyed by the chat's id, or
// by draftKey(projectId) for a new chat that hasn't been sent yet. Only one
// reply streams at a time (`turn`).
//
// Each of the puppy's messages carries its `activity` (the puppy's Thoughts: thinking
// notes, tools, permissions, errors), kept apart from the reply `text`.
//
// The user's messages can carry `pictures` ([{ key or id, name?, url }]; url
// null: a saved picture whose kept copy is gone) and `dropped` ([{ key?, name }]:
// files and folders dropped in). The model and agent are Code Puppy's own
// global settings, so no chat keeps its own.

const EMPTY_PAGE = Object.freeze({ status: 'ready', problem: null, error: '', messages: Object.freeze([]) })
const DRAFT_PREFIX = 'new:'

export const draftKey = (projectId) => `${DRAFT_PREFIX}${projectId}`
export const isDraft = (key) => typeof key === 'string' && key.startsWith(DRAFT_PREFIX)
/** The chat id to send into: null for a new chat. */
export const conversationIdOf = (key) => (isDraft(key) ? null : key)

export const initialChatState = Object.freeze({
  connection: { status: 'starting', detail: '', toolsEnabled: false, place: null, safetyNote: '', extraPlugins: [], block: null, versionNotice: '', repairNotice: '' },
  lists: {}, // projectId -> saved chats, newest first (missing = not fetched yet)
  listProblems: {}, // projectId -> why its saved chats couldn't be fetched (shown with "Try again")
  open: {}, // projectId -> key of the chat showing
  pages: {}, // key -> { status: 'loading' | 'ready' | 'failed', problem, error, messages }
  turn: null, // { projectId, key } while the puppy is answering
  usage: {}, // conversation id -> Code Puppy's latest { contextTokens, contextWindow, cost, costIsLowerBound }
  workload: { sessions: [], tasks: [] }, // what every open chat and delegated task is doing, as Code Puppy reports it
  permissions: [],
  nextId: 1,
})

export const listFor = (state, projectId) => state.lists[projectId] ?? null
export const listProblemFor = (state, projectId) => state.listProblems[projectId] ?? null
export const openKeyFor = (state, projectId) => state.open[projectId] ?? null
/** A chat's page, or an empty one if it hasn't been loaded (or written in) yet. */
export const pageFor = (state, key) => state.pages[key] ?? EMPTY_PAGE
export const hasPage = (state, key) => key in state.pages

const newestFirst = (a, b) => b.updatedAt.localeCompare(a.updatedAt)

function upsertConversation(list, conversation) {
  return [conversation, ...list.filter((existing) => existing.id !== conversation.id)].sort(newestFirst)
}

/** Add an activity entry, or replace the one with the same id (entries change as tools finish). */
function upsertEntry(activity, entry) {
  const index = activity.findIndex((existing) => existing.id === entry.id)
  if (index === -1) return [...activity, entry]
  return activity.map((existing, i) => (i === index ? entry : existing))
}

/** Code Puppy's "the run failed" notice streams in as reply text; it belongs in the puppy's Thoughts. */
function withoutNotice(text, notice) {
  if (!notice) return text
  const at = text.lastIndexOf(notice)
  return at === -1 ? text : (text.slice(0, at) + text.slice(at + notice.length)).trimEnd()
}

const puppyMessage = (id, text, phase, { activity = [], error = '', errorDetail = '', model = null } = {}) => ({
  ...(errorDetail ? { errorDetail } : {}),
  ...(model ? { model } : {}), // the model that answered, as Code Puppy named it (live replies only: saved chats don't record it)
  id,
  role: 'puppy',
  text,
  activity,
  phase,
  error,
})

/**
 * Rebuild chat bubbles from a saved transcript. `stopped` lists the (0-based)
 * turns that were stopped; turn n is the n-th message and the reply after it.
 * The puppy's entries may carry `activity`, and `outcome: 'failed'` with a
 * `friendlyError` for a reply that never finished.
 */
export function messagesFromTranscript(transcript, stopped, firstId) {
  const messages = []
  let id = firstId
  let turn = -1
  transcript.forEach((entry, i) => {
    if (entry.role === 'user') {
      turn += 1
      messages.push({
        id: id++,
        role: 'user',
        text: entry.text,
        ...(entry.pictures ? { pictures: entry.pictures } : {}),
        ...(entry.dropped ? { dropped: entry.dropped } : {}),
        ...(entry.oldMap ? { oldMap: true } : {}),
      })
      // A turn stopped before the puppy said anything still gets its "Stopped" bubble.
      if (stopped.includes(turn) && transcript[i + 1]?.role !== 'puppy') messages.push(puppyMessage(id++, '', 'stopped'))
      return
    }
    const activity = entry.activity ?? []
    if (entry.outcome === 'failed') {
      messages.push(puppyMessage(id++, entry.text, 'failed', { activity, error: entry.friendlyError ?? '', errorDetail: entry.errorDetail ?? '' }))
    } else {
      messages.push(puppyMessage(id++, entry.text, stopped.includes(turn) ? 'stopped' : 'done', { activity }))
    }
  })
  return messages
}

/** Replace one page with `change(page)`. */
function updatePage(state, key, change) {
  if (!key) return state
  return { ...state, pages: { ...state.pages, [key]: change(pageFor(state, key)) } }
}

/** Apply `change` to the reply currently streaming, if there is one. */
function updateStreamingReply(state, change) {
  return updatePage(state, state.turn?.key, (page) => {
    const index = page.messages.findLastIndex((m) => m.role === 'puppy' && m.phase === 'streaming')
    if (index === -1) return page
    return { ...page, messages: page.messages.map((message, i) => (i === index ? change(message) : message)) }
  })
}

/** The streaming reply changed by `change`, and the turn over. */
function finishTurn(state, change) {
  return { ...updateStreamingReply(state, change), turn: null }
}

/** A new chat just got saved: its draft page becomes the real chat's page. */
function adoptDraft(state, projectId, conversationId) {
  const draft = draftKey(projectId)
  if (state.turn?.key !== draft) return state
  const { [draft]: page, ...pages } = state.pages
  return {
    ...state,
    pages: { ...pages, [conversationId]: page },
    open: state.open[projectId] === draft ? { ...state.open, [projectId]: conversationId } : state.open,
    turn: { ...state.turn, key: conversationId },
  }
}

function withoutListed(state, projectId, conversationId) {
  const list = state.lists[projectId]
  return list ? { ...state, lists: { ...state.lists, [projectId]: list.filter((chat) => chat.id !== conversationId) } } : state
}

/** Note (or, with null, clear) why a project's saved chats couldn't be fetched. */
function withListProblem(state, projectId, problem) {
  const { [projectId]: _old, ...others } = state.listProblems
  return { ...state, listProblems: problem === null ? others : { ...others, [projectId]: problem } }
}

export function chatReducer(state, action) {
  const { type, payload } = action
  switch (type) {
    case 'status':
      return { ...state, connection: payload }
    case 'usage':
      return { ...state, usage: { ...state.usage, [payload.sessionId]: payload.usage } }
    case 'workload':
      return { ...state, workload: payload }

    // ---------- saved chats ----------
    case 'conversations-listing':
      return withListProblem(state, payload.projectId, null)
    case 'conversations-list-failed':
      // Nothing else changes: no list is invented and nothing is opened.
      return withListProblem(state, payload.projectId, payload.error)
    case 'conversations-listed':
      return withListProblem(
        { ...state, lists: { ...state.lists, [payload.projectId]: [...payload.conversations].sort(newestFirst) } },
        payload.projectId,
        null,
      )
    case 'conversation-shown':
      return { ...state, open: { ...state.open, [payload.projectId]: payload.key } }
    case 'new-chat': {
      const key = draftKey(payload.projectId)
      const shown = { ...state, open: { ...state.open, [payload.projectId]: key } }
      return state.turn?.key === key ? shown : updatePage(shown, key, () => EMPTY_PAGE)
    }
    case 'conversation-loading':
      return updatePage(state, payload.key, () => ({ ...EMPTY_PAGE, status: 'loading' }))
    case 'conversation-loaded': {
      const messages = messagesFromTranscript(payload.messages, payload.stopped ?? [], state.nextId)
      const loaded = updatePage(state, payload.key, () => ({ ...EMPTY_PAGE, problem: payload.problem ?? null, messages }))
      return { ...loaded, nextId: state.nextId + messages.length }
    }
    case 'conversation-load-failed':
      return updatePage(state, payload.key, () => ({ ...EMPTY_PAGE, status: 'failed', error: payload.error }))
    case 'conversation-saved': {
      const { conversation, isNew } = payload
      // An archived chat leaves the list (it stays open if it is showing).
      if (conversation.archived) return withoutListed(state, conversation.projectId, conversation.id)
      const list = state.lists[conversation.projectId]
      const listed = list ? { ...state, lists: { ...state.lists, [conversation.projectId]: upsertConversation(list, conversation) } } : state
      return isNew ? adoptDraft(listed, conversation.projectId, conversation.id) : listed
    }
    case 'conversation-removed': {
      const { projectId, conversationId } = payload
      const { [conversationId]: _gone, ...pages } = state.pages
      const without = { ...withoutListed(state, projectId, conversationId), pages }
      if (state.open[projectId] !== conversationId) return without
      return updatePage({ ...without, open: { ...without.open, [projectId]: draftKey(projectId) } }, draftKey(projectId), (page) => page ?? EMPTY_PAGE)
    }
    // A chat whose page must be fetched again (an old Workshop chat that now continues in Code Puppy 1.0).
    case 'conversation-forget-page': {
      const { [payload.key]: _old, ...pages } = state.pages
      return { ...state, pages }
    }

    // ---------- a turn ----------
    case 'user-sent': {
      const id = state.nextId
      const mine = {
        id,
        role: 'user',
        text: payload.text,
        ...(payload.pictures?.length ? { pictures: payload.pictures } : {}),
        ...(payload.dropped?.length ? { dropped: payload.dropped } : {}),
      }
      const sent = updatePage(state, payload.key, (page) => ({
        ...page,
        messages: [...page.messages, mine, puppyMessage(id + 1, '', 'streaming', { model: state.connection.model })],
      }))
      return { ...sent, nextId: id + 2, turn: { projectId: payload.projectId, key: payload.key } }
    }
    case 'update':
      // Only reply words go in the bubble; everything else arrives as 'activity'.
      return payload.type === 'text' ? updateStreamingReply(state, (m) => ({ ...m, text: m.text + payload.text })) : state
    case 'activity':
      return updateStreamingReply(state, (m) => ({ ...m, activity: upsertEntry(m.activity, payload.entry) }))
    case 'turn-finished': {
      if (payload.failure) {
        return finishTurn(state, (m) => ({
          ...m,
          text: withoutNotice(m.text, payload.failure.notice),
          phase: 'failed',
          error: payload.failure.friendly,
          errorDetail: payload.failure.detail ?? '',
        }))
      }
      return finishTurn(state, (m) => ({ ...m, ...(payload.model ? { model: payload.model } : {}), phase: payload.stopReason === 'cancelled' ? 'stopped' : 'done' }))
    }
    case 'turn-failed':
      return finishTurn(state, (m) => ({ ...m, phase: 'failed', error: payload.error, errorDetail: payload.error }))

    case 'permission-request':
      return { ...state, permissions: [...state.permissions, payload] }
    case 'permission-closed':
      return { ...state, permissions: state.permissions.filter((p) => p.id !== payload.id) }
    default:
      return state
  }
}
