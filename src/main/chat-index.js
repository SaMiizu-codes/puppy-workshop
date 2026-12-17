import { readJsonFile, writeJsonFile } from './json-file.js'

export const MAX_TITLE_CHARS = 42
const UNTITLED = 'A new chat'
/** A chat remembers at most this many dropped items (the newest). */
export const MAX_REMEMBERED_DROPS = 200

const isDropped = (item) => typeof item?.path === 'string' && typeof item?.kind === 'string'
const sameItem = (a, b) => a.path.toLowerCase() === b.path.toLowerCase()

/** A short, recognisable title from the first message: one line, cut at a word. */
export function titleFrom(text) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!flat) return UNTITLED
  if (flat.length <= MAX_TITLE_CHARS) return flat
  const cut = flat.slice(0, MAX_TITLE_CHARS - 1)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > MAX_TITLE_CHARS / 2 ? cut.slice(0, lastSpace) : cut).replace(/[\s.,;:!?-]+$/, '')}…`
}

function isValidEntry(entry) {
  return (
    entry !== null &&
    typeof entry === 'object' &&
    ['id', 'projectId', 'title', 'createdAt', 'updatedAt'].every((key) => typeof entry[key] === 'string' && entry[key]) &&
    Number.isInteger(entry.turns) &&
    Array.isArray(entry.stopped) &&
    (entry.model === undefined || typeof entry.model === 'string') &&
    (entry.agent === undefined || typeof entry.agent === 'string') &&
    (entry.dropped === undefined || (Array.isArray(entry.dropped) && entry.dropped.every(isDropped))) &&
    (entry.importedAs === undefined || typeof entry.importedAs === 'string') &&
    (entry.archived === undefined || typeof entry.archived === 'boolean')
  )
}

const newestFirst = (a, b) => b.updatedAt.localeCompare(a.updatedAt)

/**
 * The Workshop's own little card index of saved chats: which project each
 * belongs to, its title and dates, how many turns it has had and which of
 * them were stopped (Code Puppy keeps a stopped reply's text, but not the
 * fact that it was stopped), what was dropped into it (`dropped`), whether
 * it is archived, and for a chat from the old Workshop that was continued in
 * Code Puppy 1.0, the id of that continuation (`importedAs`). (`model` and
 * `agent` are only kept from older Workshops.) The conversations THEMSELVES
 * are saved by Code Puppy; nothing here holds message text.
 */
export class ChatIndex {
  #file
  #entries
  #now

  constructor({ file, log = console, now = () => new Date() }) {
    this.#file = file
    this.#now = now
    const saved = readJsonFile(file, { isValid: (data) => Array.isArray(data?.conversations), log })
    this.#entries = saved ? saved.conversations.filter(isValidEntry) : []
  }

  /** One project's chats, most recently used first. */
  list(projectId) {
    return this.#entries.filter((entry) => entry.projectId === projectId).sort(newestFirst).map((entry) => ({ ...entry }))
  }

  get(id) {
    const entry = this.#entries.find((candidate) => candidate.id === id)
    return entry ? { ...entry } : null
  }

  /** Note down a brand-new chat, titled after its first message. */
  start({ id, projectId, firstMessage, model = null, agent = null }) {
    if (this.get(id)) throw new Error(`chat ${id} is already in the index`)
    const at = this.#now().toISOString()
    const entry = {
      ...{ id, projectId, title: titleFrom(firstMessage), createdAt: at, updatedAt: at, turns: 0, stopped: [] },
      ...(model ? { model } : {}),
      ...(agent ? { agent } : {}),
    }
    this.#save([...this.#entries, entry])
    return { ...entry }
  }

  /** A turn ended (finished, stopped or failed), so Code Puppy has saved it. */
  finishTurn(id, { stopped = false } = {}) {
    const entry = this.get(id)
    if (!entry) return null
    const updated = {
      ...entry,
      turns: entry.turns + 1,
      stopped: stopped ? [...entry.stopped, entry.turns] : entry.stopped, // 0-based turn numbers
      updatedAt: this.#now().toISOString(),
    }
    return this.#replace(updated)
  }

  /** Pick a chat's model (null: back to Code Puppy's default). */
  setModel(id, model) {
    return this.#setOptional(id, 'model', model)
  }

  /** Pick a chat's agent (null: back to Code Puppy's default). */
  setAgent(id, agent) {
    return this.#setOptional(id, 'agent', agent)
  }

  /** Remember items dropped into a chat ([{ path, kind }]); one already there isn't added twice. */
  addDropped(id, items) {
    const entry = this.get(id)
    if (!entry) return null
    const dropped = [...(entry.dropped ?? [])]
    for (const { path, kind } of items.filter(isDropped)) {
      if (!dropped.some((known) => sameItem(known, { path }))) dropped.push({ path, kind })
    }
    if (dropped.length === (entry.dropped ?? []).length) return entry
    return this.#replace({ ...entry, dropped: dropped.slice(-MAX_REMEMBERED_DROPS) })
  }

  /** Note down a fork of `from`: its own chat, with the same turns (and which were stopped) so far. */
  startFork({ id, from }) {
    const parent = this.get(from)
    if (!parent || this.get(id)) return null
    const at = this.#now().toISOString()
    const entry = { id, projectId: parent.projectId, title: titleFrom(`Fork of ${parent.title}`), createdAt: at, updatedAt: at, turns: parent.turns, stopped: [...parent.stopped] }
    this.#save([...this.#entries, entry])
    return { ...entry }
  }

  rename(id, title) {
    return this.#update(id, { title: titleFrom(title) })
  }

  setArchived(id, archived) {
    return this.#setOptional(id, 'archived', archived ? true : null)
  }

  /** An old Workshop chat now continues in Code Puppy 1.0 as `nativeId`. */
  setImported(id, nativeId) {
    return this.#update(id, { importedAs: nativeId, updatedAt: this.#now().toISOString() })
  }

  /** Forget a chat (its conversation was deleted from Code Puppy). */
  remove(id) {
    const known = this.get(id)
    if (known) this.#save(this.#entries.filter((entry) => entry.id !== id))
    return known
  }

  #update(id, changes) {
    const entry = this.get(id)
    return entry ? this.#replace({ ...entry, ...changes }) : null
  }

  /** `value` under `key`, or no `key` at all when it's null. */
  #setOptional(id, key, value) {
    const entry = this.get(id)
    if (!entry) return null
    const { [key]: _old, ...rest } = entry
    return this.#replace(value ? { ...rest, [key]: value } : rest)
  }

  #replace(updated) {
    this.#save(this.#entries.map((candidate) => (candidate.id === updated.id ? updated : candidate)))
    return { ...updated }
  }

  #save(entries) {
    writeJsonFile(this.#file, { version: 1, conversations: entries })
    this.#entries = entries
  }
}
