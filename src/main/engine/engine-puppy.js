// The Workshop's chat connection, on Code Puppy 1.0's native web engine.
// Speaks the same events and calls the chat code already understands
// (conversations.js, the activity recorder, the window), so the Workshop
// looks and works as before while everything underneath is native:
//
//   events   'status' (this.state) · 'update' { type: text | thought | tool | problem }
//            'permission-request' (a NATIVE question: every option, untouched)
//            'permission-closed' { id, answer, label }
//
// Nothing here decides what the puppy may do: permission modes, approvals,
// trust and tools are Code Puppy's. Questions go to the window exactly as the
// engine asks them and the user's answer goes back exactly as given.
import { EventEmitter } from 'node:events'
import { PuppyEvents } from '../../shared/channels.js'
import { Delivery } from '../../shared/delivery.js'
import { isSlashCommand } from '../../shared/slash-commands.js'
import { agentChoicesOf, modelChoicesOf, switchedAgentOf, AGENT_NAME } from './choices.js'
import { withDroppedPaths } from './dropped-text.js'
import { EngineState } from './engine.js'
import { formSummary, permissionRequestOf, planStateOf, transcriptOf } from './describe.js'
import { repairPlugins } from './plugin-repair.js'
import { watchForSilentEnd } from './silent-end.js'
import { turnUpdates } from './turn-updates.js'
import { Workload } from './workload.js'

export const PuppyStatus = Object.freeze({
  OFFLINE: 'offline',
  STARTING: 'starting',
  READY: 'ready',
  BUSY: 'busy',
  ERROR: 'error',
  BLOCKED: 'blocked',
})

/** How long a command may stay silent before it is taken as done (some commands print nothing). */
const COMMAND_QUIET_MS = 8000

const PERMISSION_MODES = new Set(['full', 'auto', 'read-only'])

export class EnginePuppy extends EventEmitter {
  #engine
  #status = PuppyStatus.OFFLINE
  #detail = ''
  #block = null
  #versionNotice = ''
  #repairNotice = ''
  #version = ''
  #folder
  #place = null
  #live = new Set()
  #activeSessionId = null
  #stopRequested = false
  #turn = null // { id, items: Map, started, ended, resolve, notice, menu }
  #questions = new Map() // question id -> { sessionId, request }
  #permissionMode = null
  #model = null
  #agent = null
  #usage = new Map() // session id -> usage, from Code Puppy's status
  #workload = new Workload() // what every open chat and delegated task is doing (workload.js)

  /** `engine`: an Engine (engine.js). `folder`: where new chats start until useFolder() moves them. */
  constructor({ engine, folder }) {
    super()
    this.#engine = engine
    this.#folder = folder
    engine.on('state', (state) => this.#onEngineState(state))
    engine.on('event', (event) => this.#onEvent(event))
  }

  get state() {
    return {
      status: this.#status,
      detail: this.#detail,
      toolsEnabled: true,
      place: this.#place,
      extraPlugins: [],
      pluginCheckFailed: false,
      block: this.#block,
      codePuppyVersion: this.#version,
      versionNotice: this.#versionNotice,
      repairNotice: this.#repairNotice,
      acceptsPictures: true,
      safetyNote: '',
      permissionMode: this.#permissionMode,
      model: this.#model,
      agent: this.#agent,
    }
  }

  get placement() {
    return { cwd: this.#folder, allowTools: true, place: this.#place }
  }

  /** Where the next NEW chat starts (a project's folder, or the general chat's). No restart needed: one engine serves every folder. */
  useFolder(folder, place = null) {
    this.#folder = folder
    this.#place = place
  }

  /** Chats and delegated tasks as Code Puppy reports them: { sessions, tasks } (see workload.js). */
  workload() {
    return this.#workload.view()
  }

  isOpen(sessionId) {
    return this.#live.has(sessionId)
  }

  async start() {
    await this.#engine.start()
  }

  async restart() {
    this.#live.clear()
    await this.#engine.restart()
  }

  dispose() {
    this.#engine.stop()
  }

  // ---------- a turn ----------

  /**
   * Send `text` (a prompt, or one of Code Puppy's own /commands) into a chat,
   * or into a new one (`sessionId` null: `onSessionStarted(id)` is called
   * before it goes). `pictures`: [{ mimeType, data (base64) }]. `blocks`:
   * dropped items ({ path }). Resolves when the reply (or the command) is done:
   * { stopReason, usage, sessionId, delivered, delivery, failureNotice, model, agent, command }.
   */
  async sendMessage(text, { sessionId = null, onSessionStarted = () => {}, pictures = [], blocks = [] } = {}) {
    if (this.#status !== PuppyStatus.READY) throw new Error(`The puppy can\u2019t take a message right now (status: ${this.#status}).`)
    this.#stopRequested = false
    this.#setStatus(PuppyStatus.BUSY)
    let submitted = false
    try {
      let id = sessionId
      if (id && !this.#live.has(id)) await this.#reopen(id)
      if (!id) {
        id = await this.#engine.newSession(this.#folder)
        this.#live.add(id)
        onSessionStarted(id)
      }
      this.#activeSessionId = id
      const notSent = { stopReason: 'cancelled', usage: null, sessionId: id, delivered: false, delivery: Delivery.NOT_SUBMITTED, failureNotice: '' }
      if (this.#stopRequested) return notSent
      const prompt = withDroppedPaths(text, blocks)
      const command = isSlashCommand(prompt) ? prompt.trim() : null
      const turn = this.#beginTurn(id, command)
      submitted = true
      const answer = await this.#engine.send(id, prompt, { images: pictures.map((picture) => picture.data) })
      if (answer?.menu) {
        // A bare command whose form Code Puppy's page would show: nothing runs, so summarise the form now.
        turn.menu = answer.menu
        void this.#finishCommand(turn, null)
      }
      const outcome = await turn.done
      return { ...outcome, sessionId: id, delivered: true, delivery: Delivery.SUBMITTED, model: this.#model, agent: this.#agent }
    } catch (error) {
      error.delivered = submitted
      error.delivery = submitted ? Delivery.UNCERTAIN : Delivery.NOT_SUBMITTED
      throw error
    } finally {
      this.#turn = null
      this.#activeSessionId = null
      if (this.#status === PuppyStatus.BUSY) this.#setStatus(PuppyStatus.READY)
    }
  }

  async stop() {
    if (this.#status !== PuppyStatus.BUSY) return false
    this.#stopRequested = true
    const id = this.#activeSessionId
    if (id) await this.#engine.interrupt(id).catch(() => false)
    // A command turn has nothing to interrupt: finish it here.
    this.#turn?.finish({ stopReason: 'cancelled', usage: null, failureNotice: '' })
    return true
  }

  /** Answer a native question: an option label (legacy popup), or { choices, custom, decline }. */
  async answerPermission(id, answer) {
    const pending = this.#questions.get(id)
    if (!pending) return false
    const header = pending.request.questions[0]?.header ?? ''
    const given = typeof answer === 'string' ? { choices: { [header]: [answer] } } : answer === null ? { decline: true } : answer
    this.#questions.delete(id)
    const label = given.decline ? '' : Object.values(given.custom ?? {}).find(Boolean) ?? Object.values(given.choices ?? {}).flat().join(', ')
    const declined = given.decline || (pending.request.questionKind === 'approval' && (label === 'Deny' || Object.values(given.custom ?? {}).some(Boolean)))
    this.emit(PuppyEvents.PERMISSION_CLOSED, { id, answer: given.decline ? 'cancelled' : declined ? 'declined' : 'allowed', label })
    await this.#engine.answer(pending.sessionId, id, given)
    return true
  }

  // ---------- saved chats ----------

  /**
   * Re-open a saved chat: its transcript as [{ role, text, activity? }]
   * (thinking notes and tool steps as activity), ready for activity/restore.js.
   */
  async openSession(sessionId) {
    if (![PuppyStatus.READY, PuppyStatus.BUSY].includes(this.#status)) {
      throw new Error(`Saved chats can\u2019t be opened right now (status: ${this.#status}).`)
    }
    await this.#reopen(sessionId)
    const state = await this.#engine.sessionState(sessionId)
    return transcriptOf(state.items)
  }

  // ---------- model and agent: Code Puppy's own global settings ----------

  /** { models: [{ value, name }], current, global: true } */
  async modelChoices() {
    const form = await this.#engine.defaultCommandForm('model')
    const { models, current } = modelChoicesOf(form)
    // Code Puppy's own answer wins: a model added or switched in its own dialogs (or in PowerShell) is the current one.
    if (current) this.#model = current
    return { models, current: current ?? this.#model, global: true }
  }

  /** { agents: [{ name, display, description }], current, global: true } */
  async agentChoices() {
    const id = await this.#engine.defaultSessionId()
    const { notice } = await this.#engine.command(id, '/agent list')
    const { agents, current } = agentChoicesOf(notice?.text)
    if (current) this.#agent = current
    return { agents, current: this.#agent, global: true }
  }

  /**
   * Change Code Puppy's model or agent (`setting`: 'model' | 'agent'), the
   * native way: `/model NAME` / `/agent NAME`, typed into the chat being
   * looked at (or Code Puppy's default session for a new chat). Both are
   * global in Code Puppy. Resolves to { current, said }.
   */
  async applySetting(sessionId, setting, value) {
    if (setting === 'agent' && !AGENT_NAME.test(String(value))) throw new Error('That isn\u2019t an agent name.')
    if (setting === 'model' && (typeof value !== 'string' || !value || /[\r\n]/.test(value))) throw new Error('That isn\u2019t a model name.')
    const id = sessionId && this.#live.has(sessionId) ? sessionId : await this.#engine.defaultSessionId()
    const { notice } = await this.#engine.command(id, `/${setting} ${value}`)
    if (notice?.level === 'error') throw new Error(notice.text)
    if (setting === 'model') this.#model = value
    if (setting === 'agent') this.#agent = switchedAgentOf(notice?.text) ?? value
    this.#emitStatus()
    return { current: setting === 'model' ? this.#model : this.#agent, said: notice?.text ?? '' }
  }

  // ---------- saved chats: Code Puppy's own management ----------

  renameSession = (id, title) => this.#ready().rename(id, title)
  archiveSession = (id, archived) => (archived ? this.#ready().archive(id) : this.#ready().unarchive(id))

  /**
   * Delete a saved conversation. Code Puppy won't delete one that is still
   * live, so (its own way) the Workshop stops watching it and archives it,
   * which closes an idle unwatched session, then deletes it. If the delete is
   * still refused, the archive is undone, so nothing is left half-done.
   */
  async deleteSession(id) {
    const engine = this.#ready()
    // Whether or not this window opened it, the engine may still hold it live (it was watched earlier): always let go first.
    engine.unwatch(id)
    await new Promise((resolve) => setTimeout(resolve, 200))
    await engine.archive(id).catch(() => {})
    // The engine needs a moment to close a session that has only just finished a turn: ask again before giving up.
    for (let attempt = 1; ; attempt++) {
      try {
        await engine.deleteSession(id)
        break
      } catch (error) {
        if (attempt < 10 && /open in another live session|live session/i.test(String(error?.message))) {
          // Still closing: stop watching it and archive it again (that is what closes an idle session), then ask again.
          engine.unwatch(id)
          await new Promise((resolve) => setTimeout(resolve, 800))
          await engine.archive(id).catch(() => {})
          continue
        }
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, 500))
          continue
        }
        await engine.unarchive(id).catch(() => {})
        throw error
      }
    }
    this.#live.delete(id)
  }

  /** Ids of saved chats whose title or text matches `query` (Code Puppy's own search, archived ones included). */
  async searchSessions(query) {
    const rows = await this.#ready().listSessions({ query, archived: true })
    return new Set(rows.map((row) => row.id))
  }

  /**
   * Continue an old Workshop chat: Code Puppy's own importer (`/resume puppy
   * NAME`, the copy prepared by legacy/legacy-chats.js) is run in a scratch
   * session in `folder`, which it turns into the imported conversation.
   * Resolves to that conversation's id.
   */
  async importLegacy(name, folder, { timeoutMs = 60_000 } = {}) {
    const engine = this.#ready()
    const scratch = await engine.newSession(folder)
    this.#live.add(scratch)
    const command = `/resume puppy ${name}`
    const outcome = new Promise((resolve) => {
      const timer = setTimeout(() => finish({ error: 'Code Puppy didn\u2019t answer the import in time.' }), timeoutMs)
      const listener = (event) => {
        if (event.type === 'snapshot' && event.replaces === scratch && event.sessionId !== scratch) finish({ id: event.sessionId })
        else if (event.type === 'notice' && event.sessionId === scratch && event.command === command && event.level === 'error') finish({ error: event.text })
      }
      const finish = (value) => {
        clearTimeout(timer)
        engine.off('event', listener)
        resolve(value)
      }
      engine.on('event', listener)
    })
    await engine.send(scratch, command)
    const { id, error } = await outcome
    if (error) throw new Error(error)
    this.#live.add(id)
    engine.watch(id)
    return id
  }

  // ---------- Code Puppy's own switches: permission mode (global), plan mode (per chat) ----------

  /** `/permissions MODE`, Code Puppy's own command (its global setting). Resolves to what Code Puppy said. */
  async setPermissions(sessionId, mode) {
    if (!PERMISSION_MODES.has(mode)) throw new Error('That isn\u2019t one of Code Puppy\u2019s permission modes.')
    const id = sessionId && this.#live.has(sessionId) ? sessionId : await this.#ready().defaultSessionId()
    const { notice } = await this.#ready().command(id, `/permissions ${mode}`)
    if (notice?.level === 'error') throw new Error(notice.text)
    this.#permissionMode = mode
    this.#emitStatus()
    return notice?.text ?? ''
  }

  /** Plan mode of a chat (Code Puppy keeps it per chat): true, false, or null when Code Puppy didn't say. `on` changes it first. */
  async planMode(sessionId, on = undefined) {
    const engine = this.#ready()
    if (!this.#live.has(sessionId)) await this.#reopen(sessionId)
    const command = on === undefined ? '/plan status' : on ? '/plan on' : '/plan off'
    const { notice } = await engine.command(sessionId, command)
    if (notice?.level === 'error') throw new Error(notice.text)
    return planStateOf(notice?.text)
  }

  /** The names Code Puppy itself uses (its `personality` setting): { puppyName, ownerName }, null if unknown. */
  async personality() {
    const form = await this.#ready().pluginFields('personality')
    const value = (key) => form?.fields?.find((field) => field.key === key)?.value
    return { puppyName: value('puppy_name') ?? null, ownerName: value('owner_name') ?? null }
  }

  /** Set the names in Code Puppy itself, so the puppy uses them (here and in PowerShell). */
  async setPersonality({ puppyName, ownerName }) {
    const engine = this.#ready()
    if (puppyName) await engine.setPluginField('personality', 'puppy_name', puppyName)
    if (ownerName) await engine.setPluginField('personality', 'owner_name', ownerName)
  }

  /** Add `text` to the reply being written (Code Puppy's steering). Resolves to whether it reached the running turn. */
  async steer(text) {
    const id = this.#activeSessionId
    if (!id || this.#status !== PuppyStatus.BUSY) return false
    const answer = await this.#ready().steer(id, text)
    return answer?.steered === true
  }

  /** A copy of a saved chat as a new conversation (Code Puppy's own fork). Resolves to its id. */
  async fork(sessionId) {
    const id = await this.#ready().fork(sessionId)
    return id
  }

  /** The newest usage Code Puppy reported for a chat: { contextTokens, contextWindow, cost, costIsLowerBound } or null. */
  usageOf(sessionId) {
    return this.#usage.get(sessionId) ?? null
  }

  // ---------- what a chat changed, and its repository (Code Puppy's own Changes panel and git routes) ----------

  /** Run `call(engine)` on a chat that is live (reopened first if it isn't). */
  async #onLive(id, call) {
    const engine = this.#ready()
    if (!this.#live.has(id)) await this.#reopen(id)
    return call(engine)
  }

  changes = (id, scope) => this.#onLive(id, (engine) => engine.changes(id, scope))
  gitStatus = (id) => this.#onLive(id, (engine) => engine.gitStatus(id))
  draftCommit = (id, files) => this.#onLive(id, (engine) => engine.draftCommit(id, files))
  commit = (id, message, files) => this.#onLive(id, (engine) => engine.commit(id, message, files))
  push = (id, confirmed) => this.#onLive(id, (engine) => engine.push(id, confirmed))

  #ready() {
    if (this.#status !== PuppyStatus.READY && this.#status !== PuppyStatus.BUSY) throw new Error('Code Puppy isn\u2019t ready yet.')
    return this.#engine
  }

  /** Code Puppy's own completions for what's typed (slash commands, their arguments): [{ text, display, meta, start }]. */
  async complete(sessionId, text) {
    if (this.#status !== PuppyStatus.READY && this.#status !== PuppyStatus.BUSY) return []
    const id = sessionId && this.#live.has(sessionId) ? sessionId : await this.#engine.defaultSessionId()
    const found = await this.#engine.complete(id, text)
    return (Array.isArray(found) ? found : []).slice(0, 50).map((item) => ({
      text: String(item?.text ?? ''),
      display: String(item?.display ?? item?.text ?? ''),
      meta: item?.meta ? String(item.meta) : '',
      start: Number.isInteger(item?.start) ? item.start : 0,
    }))
  }

  // ---------- inside ----------

  async #reopen(sessionId) {
    const id = await this.#engine.openSession(sessionId)
    this.#live.add(id)
    return id
  }

  /** Track one turn (or command) in `id`; `done` resolves to { stopReason, usage, failureNotice, command }. */
  #beginTurn(id, command) {
    let resolve
    const done = new Promise((r) => (resolve = r))
    const turn = {
      id,
      command,
      items: new Map(),
      started: false,
      menu: null,
      done,
      quietTimer: null,
      finish: (outcome) => {
        clearTimeout(turn.quietTimer)
        clearTimeout(turn.silentTimer)
        resolve({ command, ...outcome })
      },
    }
    if (command) {
      // A command may start a turn (custom commands do); if it doesn't, it's done once it has spoken, or stayed quiet.
      turn.quietTimer = setTimeout(() => !turn.started && this.#finishCommand(turn, null), COMMAND_QUIET_MS)
    }
    this.#turn = turn
    return turn
  }

  async #finishCommand(turn, notice) {
    if (turn.started) return
    let text = notice?.text ?? ''
    if (turn.menu) {
      const form = await this.#engine.commandForm(turn.id, turn.menu).catch(() => null)
      text = form ? formSummary(turn.menu, form) : `/${turn.menu} opens a settings form. Type it with a value to change it.`
    }
    if (notice && turn.command?.startsWith('/agent ')) this.#agent = switchedAgentOf(notice.text) ?? this.#agent
    if (notice && turn.command?.startsWith('/model ') && notice.level !== 'error') this.#model = turn.command.slice('/model '.length).trim()
    if (text) this.emit(PuppyEvents.UPDATE, { type: 'text', text })
    turn.finish({ stopReason: notice?.level === 'error' ? 'refusal' : 'end_turn', usage: null, failureNotice: notice?.level === 'error' ? notice.text : '' })
  }

  /** Switch off what stops chats from answering (plugin-repair.js) and say so. */
  async #repair() {
    this.#repairNotice = (await repairPlugins(this.#engine)) || this.#repairNotice
    if (this.#repairNotice) this.#emitStatus()
  }

  #onEngineState({ state, detail, compat, versions }) {
    this.#version = versions?.running || versions?.codePuppy || ''
    this.#versionNotice = compat?.status === 'unverified' ? compat.reason : ''
    this.#block = null
    if (state !== EngineState.READY) {
      this.#live.clear()
      this.#workload.reset()
      this.emit(PuppyEvents.WORKLOAD, this.#workload.view())
    }
    switch (state) {
      case EngineState.READY:
        void this.#repair()
        return this.#setStatus(this.#status === PuppyStatus.BUSY ? PuppyStatus.BUSY : PuppyStatus.READY, '')
      case EngineState.STARTING:
        return this.#setStatus(PuppyStatus.STARTING, detail)
      case EngineState.UNSUPPORTED:
        this.#block = { kind: 'compatibility', problems: [detail] }
        return this.#setStatus(PuppyStatus.BLOCKED, detail)
      case EngineState.MISSING:
        this.#block = { kind: 'missing', problems: [detail] }
        return this.#setStatus(PuppyStatus.BLOCKED, detail)
      case EngineState.ERROR:
        this.#turn?.finish({ stopReason: 'refusal', usage: null, failureNotice: detail })
        return this.#setStatus(PuppyStatus.ERROR, detail)
      default:
        return this.#setStatus(PuppyStatus.OFFLINE, detail)
    }
  }

  #onEvent(event) {
    if (this.#workload.apply(event)) this.emit(PuppyEvents.WORKLOAD, this.#workload.view())
    if (event.type === 'live') return watchForSilentEnd(this.#turn, event.sessions)
    if (event.type === 'question') return this.#onQuestion(event)
    if (event.type === 'question-closed') return this.#onQuestionClosed(event.id)
    if (event.type === 'status' && event.status && event.sessionId) {
      const usage = {
        contextTokens: event.status.contextTokens,
        contextWindow: event.status.contextWindow,
        cost: event.status.cost,
        costIsLowerBound: event.status.costIsLowerBound,
      }
      this.#usage.set(event.sessionId, usage)
      this.emit(PuppyEvents.USAGE, { sessionId: event.sessionId, usage })
    }
    if (event.type === 'status' && event.status) {
      const changed = event.status.permissions !== this.#permissionMode || (event.sessionId === this.#turn?.id && event.status.model && event.status.model !== this.#model)
      this.#permissionMode = event.status.permissions ?? this.#permissionMode
      if (event.sessionId === this.#turn?.id && event.status.model) this.#model = event.status.model
      if (changed) this.#emitStatus()
      return
    }
    const turn = this.#turn
    if (!turn || event.sessionId !== turn.id) return
    switch (event.type) {
      case 'turn-started':
        turn.started = true
        clearTimeout(turn.quietTimer)
        clearTimeout(turn.silentTimer)
        return
      case 'notice':
        if (!turn.started && turn.command && event.command === turn.command) void this.#finishCommand(turn, event)
        return
      case 'turn-ended':
        turn.finish({
          stopReason: this.#stopRequested || event.outcome === 'cancelled' ? 'cancelled' : event.outcome === 'failed' ? 'refusal' : 'end_turn',
          usage: event.usage,
          failureNotice: event.outcome === 'failed' ? event.error ?? 'The run failed without saying why.' : '',
        })
        return
      default:
        for (const update of turnUpdates(turn, event)) this.emit(PuppyEvents.UPDATE, update)
    }
  }

  #onQuestion({ sessionId, question }) {
    if (!question || this.#questions.has(question.id)) return
    const request = permissionRequestOf(sessionId, question)
    this.#questions.set(question.id, { sessionId, request })
    this.emit(PuppyEvents.PERMISSION_REQUEST, request)
  }

  #onQuestionClosed(id) {
    if (!this.#questions.delete(id)) return
    this.emit(PuppyEvents.PERMISSION_CLOSED, { id, answer: 'cancelled', label: '' })
  }

  #setStatus(status, detail = this.#detail) {
    this.#status = status
    this.#detail = detail
    this.#emitStatus()
  }

  #emitStatus() {
    this.emit(PuppyEvents.STATUS, this.state)
  }
}
