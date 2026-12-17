// The providers Code Puppy 1.0.6 signs in only from a terminal (Claude Code, OpenRouter, vLLM): the
// Workshop opens a real Code Puppy console window for them, puts the one command to type on the clipboard,
// and watches Code Puppy itself (never a credential file) for the sign-in to appear.
//
// Why a console and not the window: Code Puppy's own dialogs refuse these ("sign in in the terminal"), and its
// `--login` mode does not know them (verified against 1.0.6). The day Code Puppy routes them through dialogs,
// the Workshop stops needing this (docs/upstream/native-graphical-claude-sign-in.md).
import { EventEmitter } from 'node:events'
import { existsSync } from 'node:fs'
import os from 'node:os'
import { FriendlyError } from '../friendly-error.js'

export const GUIDED_SIGNIN = 'guided-signin'

/** What to type in Code Puppy's window, per provider. */
export const GUIDED_COMMANDS = Object.freeze({
  claude: '/login claude-code',
  openrouter: '/login openrouter',
  vllm: '/login vllm',
})

const POLL_MS = 3000
const GIVE_UP_MS = 6 * 60_000
const UNSAFE_IN_COMMAND_LINE = /["&|<>^%\r\n]/

/**
 * Open Code Puppy in a console window of its own, in the user's own profile (or the profile the Workshop
 * itself uses, so a development copy never touches the real one). Windows only. `spawn` is injectable.
 */
export function launchConsole({ exe, env, spawn, platform = process.platform, exists = existsSync }) {
  if (platform !== 'win32') throw new FriendlyError('This sign-in opens a Windows console window. On this computer, run code-puppy in a terminal and type the command shown.')
  if (!exe || UNSAFE_IN_COMMAND_LINE.test(exe) || !exists(exe)) throw new FriendlyError('Code Puppy’s program couldn’t be found, so its window can’t be opened from here.')
  // `start` gives a console program a window of its own; the title is fixed text, the program path is checked above.
  const child = spawn('cmd.exe', ['/d', '/s', '/c', `start "Code Puppy sign-in" "${exe}"`], {
    windowsVerbatimArguments: true,
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
    cwd: os.homedir(),
    env,
  })
  child.on?.('error', () => {})
  child.unref?.()
}

export class GuidedSignIn extends EventEmitter {
  #options
  #timer = null
  #deadline = 0
  #view = { active: false, state: 'idle' }

  /**
   * `launch()`: opens the console. `clipboard`: { writeText }. `isConnected(kind)`: async, true once Code Puppy
   * reports that provider signed in. `pollMs` / `giveUpMs` / `now` are injectable for tests.
   */
  constructor({ launch, clipboard, isConnected, pollMs = POLL_MS, giveUpMs = GIVE_UP_MS, now = () => Date.now() }) {
    super()
    this.#options = { launch, clipboard, isConnected, pollMs, giveUpMs, now }
  }

  get view() {
    return this.#view
  }

  async start(kind) {
    const command = GUIDED_COMMANDS[kind]
    if (!command) throw new FriendlyError('That provider isn’t one the Workshop opens a window for.')
    this.cancel()
    try {
      this.#options.clipboard.writeText(command)
      this.#options.launch()
    } catch (error) {
      this.#show({ active: false, state: 'failed', kind, command, error: error instanceof FriendlyError ? error.message : 'Code Puppy’s window couldn’t be opened.' })
      throw error
    }
    this.#deadline = this.#options.now() + this.#options.giveUpMs
    this.#show({ active: true, state: 'waiting', kind, command })
    this.#schedule(kind)
    return this.#view
  }

  /** Put the command on the clipboard again (the person pasted something else meanwhile). */
  recopy() {
    if (this.#view.active) this.#options.clipboard.writeText(this.#view.command)
  }

  cancel() {
    clearTimeout(this.#timer)
    this.#timer = null
    if (this.#view.active) this.#show({ ...this.#view, active: false, state: 'cancelled' })
  }

  dismiss() {
    if (!this.#view.active) this.#show({ active: false, state: 'idle' })
  }

  #schedule(kind) {
    this.#timer = setTimeout(async () => {
      if (!this.#view.active || this.#view.kind !== kind) return
      let connected = false
      try {
        connected = await this.#options.isConnected(kind)
      } catch {
        connected = false
      }
      if (!this.#view.active || this.#view.kind !== kind) return
      if (connected) return this.#end('done', kind)
      if (this.#options.now() >= this.#deadline) return this.#end('timeout', kind)
      this.#schedule(kind)
    }, this.#options.pollMs)
    this.#timer.unref?.()
  }

  #end(state, kind) {
    this.#timer = null
    this.#show({ active: false, state, kind, command: this.#view.command })
    this.emit('ended', { kind, state })
  }

  #show(view) {
    this.#view = view
    this.emit(GUIDED_SIGNIN, view)
  }
}
