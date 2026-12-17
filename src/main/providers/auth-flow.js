// One AI sign-in at a time, run by Code Puppy and only shown by the Workshop.
//
// Code Puppy's own settings actions (`/login` "Add an account", `/model` "Add a model") ask through
// dialogs while they run: a choice, a name, a secret, or a waiting screen that shows a sign-in link and
// closes by itself when the browser comes back. This class starts such an action, answers the dialogs
// whose answer the Workshop already knows (which provider, what to call the account), hands the rest to
// the window as plain descriptions, and tells the window how it ended.
//
// Credentials never pass through here except as the ONE value a secret dialog is answered with, which
// arrives from the secure window (secret-window.js), goes straight to Code Puppy and is not kept, logged
// or sent to the main window. The window only ever sees a dialog's title, options and wording.
import { EventEmitter } from 'node:events'
import { firstLink, isSignInLink, needsTerminal, withoutLink } from '../../shared/providers.js'
import { FriendlyError } from '../friendly-error.js'

export const AUTH_FLOW = 'auth-flow'
const MAX_MESSAGE = 400

const IDLE = Object.freeze({ active: false, finished: false })

/** What an unfinished or failed sign-in says, in words a person can act on. */
export function failureWords(error) {
  const said = String(error?.message ?? error ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_MESSAGE)
  if (/headers timeout|UND_ERR|fetch failed|terminated/i.test(said)) return 'The sign-in took too long or Code Puppy stopped answering. Nothing was changed; you can try again.'
  return said || 'Code Puppy couldn’t finish that sign-in.'
}

export class AuthFlow extends EventEmitter {
  #engine
  #openLink
  #secret
  #run = null
  #view = IDLE
  #current = null

  /**
   * `engine`: the Engine (events, runAction, answerDialog). `openLink(url)`: opens a link in the browser.
   * `secret`: { open({ id, title, label }), close() }, the secure entry window.
   */
  constructor({ engine, openLink, secret }) {
    super()
    this.#engine = engine
    this.#openLink = openLink
    this.#secret = secret
    engine.on('event', (event) => this.#onEvent(event))
    engine.on('state', ({ state }) => state !== 'ready' && this.#run && this.cancel())
  }

  /** What the window shows (no secrets, ever). */
  get view() {
    return this.#view
  }

  get busy() {
    return this.#run !== null
  }

  /**
   * Start a plan: { kind, command, key?, heading, script: [{ kind, title: RegExp, answer(dialog) }] }.
   * Returns at once with the first view; the window follows the 'auth-flow' events.
   */
  start(plan) {
    if (this.#run) throw new FriendlyError('Another sign-in is open. Finish or cancel it first.')
    this.#run = { plan, script: plan.script.map((step) => ({ ...step, used: false })), opened: null, cancelling: false }
    this.#current = null
    this.#show({ active: true, finished: false, kind: plan.kind, heading: plan.heading, dialog: null, link: null, shown: '', secretOpen: false })
    const run = this.#run
    this.#engine.runAction(plan.command, plan.key ?? 'add').then(
      (done) =>
        this.#finish(run, run.problem ? { ok: false, error: run.problem } : run.cancelling ? { ok: false, cancelled: true, error: 'Cancelled. Nothing was changed.' } : { ok: true, messages: (done?.messages ?? []).map((m) => String(m).slice(0, MAX_MESSAGE)) }),
      (error) => this.#finish(run, { ok: false, error: failureWords(error), terminal: needsTerminal(error?.message) }),
    )
    return this.#view
  }

  /** An answer typed in the main window. A secret dialog is never answered here: only cancelled. */
  answer(id, value) {
    const dialog = this.#current
    if (!dialog || dialog.id !== id) return false
    if (dialog.secret && value !== null) throw new TypeError('A secret is entered in the secure window only.')
    void this.#reply(dialog.id, value)
    return true
  }

  /** The secure window's answer to the open secret dialog. */
  secretAnswer(id, value) {
    const dialog = this.#current
    if (!dialog?.secret || dialog.id !== id) return false
    void this.#reply(id, value)
    return true
  }

  /** Back out of whatever is open (also what closing the secure window does). */
  cancel() {
    if (this.#run) this.#run.cancelling = true
    const dialog = this.#current
    if (dialog) void this.#reply(dialog.id, null)
    else if (this.#run) this.#finish(this.#run, { ok: false, error: 'Cancelled.', cancelled: true })
    return true
  }

  /** Forget a finished sign-in's result (the window has shown it). */
  dismiss() {
    if (!this.#run) this.#show(IDLE)
  }

  /** The waiting dialog's link again (the window's "Open the link again"). Only a recognised sign-in link opens. */
  reopenLink() {
    const link = this.#view.link
    if (this.#run && link && isSignInLink(link)) this.#openLink(link)
  }

  // ---------- inside ----------

  #onEvent(event) {
    if (!this.#run) return
    if (event.type === 'dialog' && event.dialog) this.#onDialog(event.dialog)
    else if (event.type === 'dialog-shown' && this.#current?.id === event.id) this.#onShown(event.text)
    else if (event.type === 'dialog-closed' && this.#current?.id === event.id) {
      this.#current = null
      this.#secret.close()
      this.#show({ ...this.#view, dialog: null, secretOpen: false })
    }
  }

  #onDialog(dialog) {
    const step = this.#run.script.find((candidate) => !candidate.used && candidate.kind === dialog.kind && candidate.title.test(dialog.title))
    if (step) {
      step.used = true
      const answer = step.answer(dialog)
      if (answer === null) this.#run.problem = 'Code Puppy doesn’t offer that choice here. Nothing was changed.' // a plan that can't find its option ends, never guesses
      void this.#reply(dialog.id, answer)
      return
    }
    this.#current = dialog
    if (dialog.secret) this.#secret.open({ id: dialog.id, title: dialog.title, label: dialog.label })
    this.#show({ ...this.#view, dialog, secretOpen: dialog.secret })
    if (dialog.kind === 'wait') this.#onShown(dialog.shown)
  }

  #onShown(text) {
    const link = firstLink(text)
    const allowed = Boolean(link) && isSignInLink(link)
    if (allowed && this.#run.opened !== link) {
      this.#run.opened = link
      this.#openLink(link) // the person just asked for this sign-in: the browser opens by itself
    }
    this.#show({ ...this.#view, link: allowed ? link : null, shown: withoutLink(text, link) })
  }

  async #reply(id, value) {
    try {
      await this.#engine.answerDialog(id, value)
    } catch (error) {
      if (this.#run) this.#finish(this.#run, { ok: false, error: failureWords(error) })
    }
  }

  #finish(run, outcome) {
    if (this.#run !== run) return
    this.#run = null
    this.#current = null
    this.#secret.close()
    this.#show({ active: false, finished: true, kind: run.plan.kind, heading: run.plan.heading, ...outcome })
    this.emit('finished', { kind: run.plan.kind, ok: outcome.ok === true })
  }

  #show(view) {
    this.#view = view
    this.emit(AUTH_FLOW, view)
  }
}
