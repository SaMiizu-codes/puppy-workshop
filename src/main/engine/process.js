// The Code Puppy engine: `code-puppy --web --port 0 --token-file FILE`, hidden
// in the background, with the user's own settings (no XDG overrides: the
// Workshop and PowerShell share conversations, as decided).
//
// Local-only and authenticated (verified in M0, see the rebuild plan §10.1):
// with --token-file the engine listens on 127.0.0.1 only and refuses every
// request without the token. The Workshop makes a new random token for every
// start, keeps the file inside its own app-data folder (pax doesn't check the
// file's permissions on Windows), refuses any address that isn't loopback,
// and deletes the file when the engine stops.
import { execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { systemProgram } from '../system/find-program.js'

export const STARTUP_TIMEOUT_MS = 90_000
const STDERR_TAIL_LINES = 40
const TOKEN_FILE = 'engine-token'
/** What the engine prints once it listens (cli/web.py). */
const READY_LINE = /Web UI running at (http:\/\/[^\s/]+\/)/
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '[::1]', 'localhost'])

export class EngineStartError extends Error {}

/** A fresh URL-safe token of 43 characters (pax wants at least 32). */
export const newToken = () => randomBytes(32).toString('base64url')

/** The engine's address from one line of its output, only if it is loopback; else null. */
export function readyUrl(line) {
  const match = READY_LINE.exec(line)
  if (!match) return null
  const url = new URL(match[1])
  if (url.protocol !== 'http:' || !LOOPBACK_HOSTS.has(url.hostname)) {
    throw new EngineStartError(`Code Puppy offered a non-local address (${url.host}); the Workshop only talks to it on this computer.`)
  }
  return url.href
}

/** The engine's command line (arguments after the executable). */
export const engineArgs = (tokenFile, extra = []) => ['--web', '--port', '0', '--token-file', tokenFile, ...extra]

/** Kill the engine and anything it started (on Windows a plain kill can orphan Python). */
export function killProcessTree(child, { run = execFile } = {}) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return
  if (process.platform === 'win32') {
    run(systemProgram('taskkill'), ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {})
  } else {
    child.kill('SIGTERM')
  }
}

/**
 * One engine process. `start()` resolves to { url, token } once it listens.
 * Events: 'exit' { code, signal, expected } (expected: stop() asked for it).
 *
 * `command`: full path to code-puppy (never a bare name: see find-program.js).
 * `cwd`: where it starts (its default session's folder).
 * `stateDir`: the Workshop's own folder for the token file.
 * `env`/`args`: additions for tests (a fake engine); the app passes none.
 */
export class EngineProcess extends EventEmitter {
  #options
  #child = null
  #tokenFile = null
  #stderr = []
  #stopping = false

  constructor({ command, cwd, stateDir, env = {}, args = [], spawnImpl = spawn, timeoutMs = STARTUP_TIMEOUT_MS }) {
    super()
    this.#options = { command, cwd, stateDir, env, args, spawnImpl, timeoutMs }
  }

  get pid() {
    return this.#child?.pid ?? null
  }

  /** The last lines the engine wrote to stderr and stdout, for friendly errors and the diagnostic log. */
  get outputTail() {
    return this.#stderr.join('\n')
  }

  async start() {
    if (this.#child) throw new EngineStartError('The engine is already running.')
    const { command, cwd, stateDir, env, args, spawnImpl, timeoutMs } = this.#options
    if (!command) throw new EngineStartError('Code Puppy isn\u2019t installed (no code-puppy command was found).')
    const token = newToken()
    mkdirSync(stateDir, { recursive: true })
    this.#tokenFile = path.join(stateDir, TOKEN_FILE)
    writeFileSync(this.#tokenFile, token, { encoding: 'utf8', mode: 0o600 })
    this.#stopping = false
    this.#stderr = []

    const child = spawnImpl(command, [...args, ...engineArgs(this.#tokenFile)], {
      cwd,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...env, PYTHONIOENCODING: 'utf-8', CODE_PUPPY_NO_SPLASH: '1', NoDefaultCurrentDirectoryInExePath: '1' },
    })
    this.#child = child

    return await new Promise((resolve, reject) => {
      let settled = false
      const settle = (fn, value) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        fn(value)
      }
      const timer = setTimeout(() => {
        settle(reject, new EngineStartError(`Code Puppy took longer than ${Math.round(timeoutMs / 1000)}s to start.`))
        this.stop()
      }, timeoutMs)

      const onLine = (line) => {
        if (!line.trim()) return
        this.#stderr.push(line)
        this.#stderr.splice(0, Math.max(0, this.#stderr.length - STDERR_TAIL_LINES))
        if (settled) return
        try {
          const url = readyUrl(line)
          if (url) settle(resolve, { url, token })
        } catch (error) {
          settle(reject, error)
          this.stop()
        }
      }
      lines(child.stdout, onLine)
      lines(child.stderr, onLine)

      child.once('error', (error) => {
        settle(reject, new EngineStartError(error?.code === 'ENOENT' ? `Couldn\u2019t find Code Puppy at "${command}".` : String(error?.message ?? error)))
      })
      child.once('exit', (code, signal) => {
        const expected = this.#stopping
        this.#child = null
        this.#removeToken()
        settle(reject, new EngineStartError(`Code Puppy stopped while starting (${signal ? `signal ${signal}` : `exit code ${code}`}).`))
        this.emit('exit', { code, signal, expected })
      })
    })
  }

  /** Stop the engine (its sessions are saved after every turn). */
  stop() {
    this.#stopping = true
    killProcessTree(this.#child)
    this.#removeToken()
  }

  #removeToken() {
    if (!this.#tokenFile) return
    rmSync(this.#tokenFile, { force: true })
    this.#tokenFile = null
  }
}

/** Call `onLine` for every line `stream` produces. */
function lines(stream, onLine) {
  if (!stream) return
  let pending = ''
  stream.setEncoding?.('utf8')
  stream.on('data', (chunk) => {
    pending += chunk
    const parts = pending.split(/\r?\n/)
    pending = parts.pop()
    for (const part of parts) onLine(part)
  })
  stream.on('end', () => pending && onLine(pending))
}
