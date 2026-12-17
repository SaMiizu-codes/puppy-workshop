// The Workshop's one connection to Code Puppy: starts the engine, checks it is
// a version this build understands, and turns everything into Workshop events
// (adapters/web-v2.js). The window only ever sees this module's events and
// calls, never the engine's addresses, token, or wire shapes.
//
// Native by design: nothing here decides what the puppy may do. Approvals,
// permission modes, trust and tools are Code Puppy's; the Workshop shows its
// questions and passes the user's answer back unchanged.
import { EventEmitter } from 'node:events'
import { EngineClient } from './client.js'
import { CompatStatus, judge } from './compat.js'
import { installedCodePuppy } from './installed.js'
import { EngineProcess } from './process.js'
import * as web from './adapters/web-v2.js'

export const EngineState = Object.freeze({
  OFFLINE: 'offline',
  STARTING: 'starting',
  READY: 'ready',
  UNSUPPORTED: 'unsupported', // running but not a protocol this build speaks (or too old): no chat here
  MISSING: 'missing',
  ERROR: 'error',
})

const RESTART_DELAYS_MS = [1000, 5000, 15_000]

/**
 * Events: 'state' { state, detail, compat, versions }, 'event' (a Workshop event, adapters/web-v2.js).
 * Options are for tests: `installed` replaces the disk check, `makeProcess`/`makeClient` the real ones.
 */
export class Engine extends EventEmitter {
  #options
  #process = null
  #client = null
  #endpoint = null // { url, token } while the engine runs
  #state = EngineState.OFFLINE
  #detail = ''
  #compat = null
  #versions = { codePuppy: null, pax: null, running: '' }
  #watched = new Set()
  #restarts = 0
  #restartTimer = null
  #stopping = false

  /**
   * `env`: the engine profile's environment (profile.js): {} for the user's
   * own Code Puppy profile, XDG folders for a development or test copy.
   */
  constructor({ cwd, stateDir, env = {}, args = [], installed = installedCodePuppy, makeProcess = (o) => new EngineProcess(o), makeClient = (o) => new EngineClient(o), autoRestart = true }) {
    super()
    this.#options = { cwd, stateDir, env, args, installed, makeProcess, makeClient, autoRestart }
  }

  get state() {
    return { state: this.#state, detail: this.#detail, compat: this.#compat, versions: { ...this.#versions } }
  }

  async start() {
    if ([EngineState.STARTING, EngineState.READY].includes(this.#state)) return this.state
    this.#stopping = false
    clearTimeout(this.#restartTimer)
    const found = this.#options.installed()
    this.#versions = { codePuppy: found.codePuppy, pax: found.pax, running: '' }
    const before = judge(found)
    if (before.status === CompatStatus.MISSING || !found.command) return this.#set(EngineState.MISSING, before.reason || 'Code Puppy isn\u2019t installed.', before)
    if (before.status === CompatStatus.UNSUPPORTED) return this.#set(EngineState.UNSUPPORTED, before.reason, before)

    this.#set(EngineState.STARTING, 'Waking the puppy up\u2026', before)
    const engineProcess = this.#options.makeProcess({ command: found.command, cwd: this.#options.cwd, stateDir: this.#options.stateDir, env: this.#options.env, args: this.#options.args })
    this.#process = engineProcess
    engineProcess.on('exit', (info) => this.#onExit(engineProcess, info))
    try {
      const { url, token } = await engineProcess.start()
      this.#endpoint = { url, token }
      const client = this.#options.makeClient({ url, token })
      this.#client = client
      client.on('message', (message) => this.#onMessage(message))
      const snapshot = await client.get(web.routes.defaultState())
      const shapeOk = web.looksLikeSnapshot(snapshot)
      this.#versions.running = typeof snapshot?.version === 'string' ? snapshot.version : ''
      const compat = judge({ ...found, shapeOk })
      if (compat.status === CompatStatus.UNSUPPORTED) return this.#set(EngineState.UNSUPPORTED, compat.reason, compat)
      await client.connect()
      if (this.#watched.size) client.watch([...this.#watched])
      this.#restarts = 0
      return this.#set(EngineState.READY, '', compat)
    } catch (error) {
      const tail = engineProcess.outputTail?.split('\n').slice(-4).join('\n')
      this.#teardown()
      return this.#set(EngineState.ERROR, [error?.message ?? String(error), tail].filter(Boolean).join('\n'), this.#compat)
    }
  }

  stop() {
    this.#stopping = true
    clearTimeout(this.#restartTimer)
    this.#teardown()
    this.#set(EngineState.OFFLINE, '', this.#compat)
  }

  async restart() {
    this.stop()
    return this.start()
  }

  // ---------- sessions ----------

  /** Saved conversations, flattened: [{ id, title, workspace, project, updatedAt, ... }]. */
  async listSessions({ query = '', archived = false } = {}) {
    return web.sessionsOf(await this.#call().get(web.routes.sessions(query, archived)))
  }

  /** Start a live session in `folder`; resolves to its conversation id. */
  async newSession(folder) {
    const { id } = await this.#call().post(web.routes.newSession(), { workspace: folder ?? null })
    this.watch(id)
    return id
  }

  /** Make a saved conversation live again (or join it if it already is); resolves to its id. */
  async openSession(id) {
    const opened = await this.#call().post(web.routes.open(id))
    this.watch(opened.id)
    return opened.id
  }

  /** A saved conversation's transcript without opening it: { id, title, workspace, items, openable, missing, ownerPid }. */
  async transcript(id) {
    const raw = await this.#call().get(web.routes.transcript(id))
    return {
      id: raw.id,
      title: raw.title ?? null,
      workspace: raw.workspace ?? '',
      items: (raw.items ?? []).map(web.itemOf).filter(Boolean),
      openable: raw.openable !== false,
      missing: raw.missing === true,
      ownerPid: raw.owner_pid ?? null,
    }
  }

  /** A live session's full state, as a Workshop snapshot. */
  async sessionState(id) {
    return web.snapshotOf(await this.#call().get(web.routes.state(id)))
  }

  /** Rename; the engine refuses while the conversation is still being saved ("Session changed"), so try again briefly. */
  rename = (id, title) => this.#retryWhileSaving(() => this.#call().post(web.routes.rename(id), { title }))
  fork = async (id) => (await this.#call().post(web.routes.fork(id))).id
  archive = (id) => this.#call().post(web.routes.archive(id))
  unarchive = (id) => this.#call().post(web.routes.unarchive(id))
  deleteSession = (id) => this.#call().delete(web.routes.remove(id))

  /** Stream these sessions' events (adds to the ones already watched). */
  watch(...ids) {
    for (const id of ids) if (id) this.#watched.add(id)
    this.#client?.watch([...this.#watched])
  }

  unwatch(...ids) {
    for (const id of ids) this.#watched.delete(id)
    this.#client?.watch([...this.#watched])
  }

  // ---------- a turn ----------

  /**
   * Enter `text` (a prompt or a /command, exactly as typed) with `images`
   * ([base64 PNG/JPEG...]). Resolves to { menu }: a bare command whose form
   * the window should show instead (for example `permissions`).
   */
  async send(id, text, { images = [] } = {}) {
    return (await this.#call().post(web.routes.input(id), { text, images })) ?? { menu: null }
  }

  /** Steer the running turn with `text` (or queue it when nothing runs): { steered, menu }. */
  steer = (id, text) => this.#call().post(web.routes.steer(id), { text })
  interrupt = async (id) => (await this.#call().post(web.routes.interrupt(id)))?.interrupted === true
  editQueued = (id, inputId, text) => this.#call().put(web.routes.queued(id, inputId), { text })
  removeQueued = (id, inputId) => this.#call().delete(web.routes.queued(id, inputId))
  steerQueued = async (id, inputId) => (await this.#call().post(`${web.routes.queued(id, inputId)}/steer`))?.steered === true
  rewind = (id, runId, text = null) => this.#call().post(web.routes.rewind(id, runId), { text })

  /**
   * Run one of Code Puppy's own commands (`/model NAME`, `/agent list`...) in
   * a session and wait for what it says: { notice: { text, level } | null,
   * menu }. `menu` names a bare command whose form the window shows instead;
   * `notice` is null when the command said nothing within `timeoutMs`.
   */
  async command(id, text, { timeoutMs = 10_000 } = {}) {
    const typed = text.trim()
    const waiting = this.#waitForEvent((event) => event.type === 'notice' && event.sessionId === id && event.command === typed, timeoutMs)
    let answer
    try {
      answer = await this.send(id, typed)
    } catch (error) {
      waiting.cancel()
      throw error
    }
    if (answer?.menu) {
      waiting.cancel()
      return { notice: null, menu: answer.menu }
    }
    const notice = await waiting.promise
    return { notice: notice ? { text: notice.text, level: notice.level } : null, menu: null }
  }

  /** The session `--web` started with (always live): where global commands run when no chat is open. */
  async defaultSessionId() {
    const snapshot = await this.#call().get(web.routes.defaultState())
    return snapshot?.session?.id ?? null
  }

  /** A command's form from the default session (no chat needed). */
  defaultCommandForm = (name) => this.#call().get(`/api/commands/${encodeURIComponent(name)}/fields`)

  /** Answer a question exactly as asked (see web.answerBody). */
  answer = (id, questionId, answer) => this.#call().post(web.routes.question(id, questionId), web.answerBody(answer))

  // ---------- lookups ----------

  /** Completions for what's typed (slash commands, their arguments): [{ text, display, meta, start }]. */
  complete = (id, text) => this.#call().get(web.routes.complete(id, text))
  files = (id, query) => this.#call().get(web.routes.files(id, query))
  models = () => this.#call().get(web.routes.models())
  /** A command's own form (e.g. `model`, `permissions`): { title, fields }. */
  commandForm = (id, name) => this.#call().get(web.routes.commandFields(id, name))
  changes = async (id, scope) => web.changesOf(await this.#call().get(web.routes.changes(id, scope)))
  gitStatus = async (id) => web.gitStatusOf(await this.#call().get(web.routes.git(id)))
  /** Code Puppy drafts a commit message with the chat's model: { message }. */
  draftCommit = (id, files = null) => this.#call().post(web.routes.gitDraft(id), { files })
  commit = async (id, message, files = null) => {
    const done = await this.#call().post(web.routes.gitCommit(id), { message, files })
    return { message: done.message, status: web.gitStatusOf(done.status) }
  }
  push = async (id, confirmed = false) => {
    const done = await this.#call().post(web.routes.gitPush(id), { confirmed })
    return { message: done.message, status: web.gitStatusOf(done.status) }
  }
  plugins = () => this.#call().get(web.routes.plugins())
  /**
   * Run one of a command's menu actions (e.g. /login "add"): it asks through dialogs while it runs, so this
   * resolves only when it is finished, to { messages } (or rejects with Code Puppy's own words).
   */
  runAction = (name, key) => this.#call().post(web.routes.commandAction(name, key), null)
  /** Answer (a value) or cancel (null) an open dialog. The value may be a secret: never logged or kept here. */
  answerDialog = (id, value) => this.#call().post(web.routes.dialog(id), { value })
  /** The accounts and saved key names (/accounts, /keys): what is connected, without any secret. */
  accountsForm = () => this.defaultCommandForm('accounts')
  keysForm = () => this.defaultCommandForm('keys')
  /** A plugin's settings form ({ title, fields: [{ key, value, ... }] }), and changing one field. */
  pluginFields = (name) => this.#call().get(`/api/plugins/${encodeURIComponent(name)}/fields`)
  setPluginField = (name, key, value) => this.#call().post(`/api/plugins/${encodeURIComponent(name)}/fields/${encodeURIComponent(key)}`, { value })
  image = (id, imageId) => this.#call().bytes(web.routes.image(id, imageId))

  // ---------- inside ----------

  #call() {
    if (this.#state !== EngineState.READY || !this.#client) {
      throw new Error(this.#state === EngineState.STARTING ? 'The puppy is still waking up.' : 'Code Puppy isn\u2019t running right now.')
    }
    return this.#client
  }

  /** { promise, cancel }: resolves to the first event matching `test`, or null after `timeoutMs`. */
  #waitForEvent(test, timeoutMs) {
    let listener
    let timer
    let finish
    const promise = new Promise((resolve) => {
      finish = (value) => {
        clearTimeout(timer)
        this.off('event', listener)
        resolve(value)
      }
      listener = (event) => test(event) && finish(event)
      this.on('event', listener)
      timer = setTimeout(() => finish(null), timeoutMs)
    })
    return { promise, cancel: () => finish(null) }
  }

  async #retryWhileSaving(run, attempts = 5) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await run()
      } catch (error) {
        if (attempt >= attempts || !/session changed/i.test(error?.message ?? '')) throw error
        await new Promise((resolve) => setTimeout(resolve, 150 * attempt))
      }
    }
  }

  #onMessage(message) {
    this.emit('event', web.toWorkshopEvent(message))
  }

  #onExit(engineProcess, { code, signal, expected }) {
    if (engineProcess !== this.#process) return
    this.#teardown()
    if (expected || this.#stopping) return
    const detail = `Code Puppy stopped unexpectedly (${signal ? `signal ${signal}` : `exit code ${code}`}).`
    this.#set(EngineState.ERROR, detail, this.#compat)
    if (!this.#options.autoRestart || this.#restarts >= RESTART_DELAYS_MS.length) return
    const delay = RESTART_DELAYS_MS[this.#restarts++]
    this.#restartTimer = setTimeout(() => this.start(), delay)
  }

  /**
   * The address of Code Puppy's OWN page (its token included), for main to
   * open in a window of its own when this Workshop doesn't understand the
   * engine's protocol. Never sent to the Workshop's window. null when not running.
   */
  pageUrl() {
    if (!this.#endpoint || ![EngineState.READY, EngineState.UNSUPPORTED].includes(this.#state)) return null
    const page = new URL(this.#endpoint.url)
    page.searchParams.set('token', this.#endpoint.token)
    return page.href
  }

  #teardown() {
    this.#endpoint = null
    this.#client?.close()
    this.#client = null
    const engineProcess = this.#process
    this.#process = null
    engineProcess?.stop()
  }

  #set(state, detail, compat) {
    this.#state = state
    this.#detail = detail
    this.#compat = compat ?? null
    const snapshot = this.state
    this.emit('state', snapshot)
    return snapshot
  }
}
