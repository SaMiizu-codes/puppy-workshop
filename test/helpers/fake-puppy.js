import { EventEmitter } from 'node:events'
import { withDroppedPaths } from '../../src/main/engine/dropped-text.js'

/**
 * A pretend Code Puppy that "saves" transcripts in memory, like the real one
 * does on disk. `script` lists [event, payload] pairs to emit while the next
 * message is being answered; thinking notes are saved with the reply, as
 * Code Puppy does (each saved note is one whole streamed note). Dropped
 * items are saved as `@path` lines in the message, as the native engine does.
 * The model and agent are Code Puppy's global settings (`applied` records them).
 */
export class FakePuppy extends EventEmitter {
  saved = new Map() // session id -> transcript
  live = new Set()
  sent = []
  failOpen = false
  stopBeforeDelivery = false
  script = []
  outcome = { stopReason: 'end_turn' }
  state = { status: 'ready', detail: '' }
  choices = { models: [{ value: 'model-a', name: 'Model A' }, { value: 'model-b', name: 'Model B' }], current: 'model-a', global: true }
  agents = {
    agents: [
      { name: 'code-puppy', display: 'Code-Puppy', description: 'Everyday coding.' },
      { name: 'planning-agent', display: 'Planning Agent', description: 'Plans first.' },
    ],
    current: 'code-puppy',
    global: true,
  }
  applied = [] // [{ sessionId, setting, value }]
  placement = { cwd: null, allowTools: true, place: null }
  #next = 1

  async modelChoices() {
    return this.choices
  }
  async agentChoices() {
    return this.agents
  }

  async applySetting(sessionId, setting, value) {
    const known = setting === 'model' ? this.choices.models.map((m) => m.value) : this.agents.agents.map((a) => a.name)
    if (!known.includes(value)) throw new Error(`Unknown ${setting}: ${value}`)
    this.applied.push({ sessionId, setting, value })
    return { current: value, said: `Switched to ${value}.` }
  }
  async complete(sessionId, text) {
    return text.startsWith('/') ? [{ text: 'compact', display: '/compact', meta: 'Compact this chat', start: text.length - 1 }] : []
  }

  // Code Puppy's own management of saved chats (renames, archives, deletes, search, imports are recorded).
  managed = []
  async renameSession(id, title) {
    this.managed.push(['rename', id, title])
  }
  async archiveSession(id, archived) {
    this.managed.push(['archive', id, archived])
  }
  async deleteSession(id) {
    this.managed.push(['delete', id])
    this.saved.delete(id)
  }
  async searchSessions(query) {
    return new Set([...this.saved].filter(([, entries]) => entries.some((entry) => entry.text.toLowerCase().includes(query))).map(([id]) => id))
  }
  /** Like Code Puppy's importer: a new conversation holding the old chat's messages. */
  importFrom = null // (name) => transcript, set by tests
  async importLegacy(name, folder) {
    if (!this.importFrom) throw new Error('nothing to import')
    const id = `imported-${name}`
    this.managed.push(['import', name, folder])
    this.saved.set(id, this.importFrom(name))
    this.live.add(id)
    return id
  }

  isOpen(id) {
    return this.live.has(id)
  }
  restart() {
    this.live.clear()
  }
  async openSession(id) {
    if (this.failOpen) throw new Error('pipe broke')
    this.live.add(id)
    return [...(this.saved.get(id) ?? [])]
  }
  async sendMessage(text, { sessionId, onSessionStarted, pictures = [], blocks = [], grants = [], model = null, agent = null }) {
    if (sessionId && !this.live.has(sessionId)) throw new Error('not open')
    const id = sessionId ?? `sess_${this.#next++}`
    if (!sessionId) {
      this.live.add(id)
      onSessionStarted(id)
    }
    await this.beforeSubmit?.() // like the real one starting a new chat: time for things to change
    this.sent.push({
      id,
      text,
      ...(pictures.length ? { pictures } : {}),
      ...(blocks.length ? { blocks } : {}),
      ...(grants.length ? { grants } : {}),
      ...(model ? { model } : {}),
      ...(agent ? { agent } : {}),
    })
    if (this.stopBeforeDelivery) return { stopReason: 'cancelled', sessionId: id, delivered: false }
    const notes = []
    let lastWasThought = false
    for (const [event, payload] of this.script) {
      this.emit(event, payload)
      const isThought = payload.type === 'thought'
      if (isThought && lastWasThought) notes[notes.length - 1] += payload.text // one note, in pieces
      else if (isThought) notes.push(payload.text)
      lastWasThought = isThought
    }
    const activity = notes.map((note) => ({ kind: 'thought', text: note }))
    const asSaved = withDroppedPaths(text, blocks)
    this.saved.set(id, [...(this.saved.get(id) ?? []), { role: 'user', text: asSaved }, { role: 'puppy', text: `re: ${text}`, activity }])
    this.script = []
    return { ...this.outcome, sessionId: id, delivered: true }
  }
}
