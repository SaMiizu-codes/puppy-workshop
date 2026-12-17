// Code Puppy updates from the Workshop: check PyPI (the same feed Code Puppy's
// own /update uses), install an exact version with `uv tool install
// code-puppy==X --force` (the engine is stopped first: Windows locks a
// running program), restart, and offer to go back to the version before.
//
// Never automatic. Versions this Workshop wasn't checked with (compat.js)
// are only installed with an explicit "yes, I understand". Settings and chats
// live in Code Puppy's own folder and are untouched by an install.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { readJsonFile, writeJsonFile } from '../json-file.js'
import { FriendlyError } from '../friendly-error.js'
import { updateAdvice } from './compat.js'
import { compareVersions, isPrerelease, isVersion } from './versions.js'

export class UpdateError extends FriendlyError {}

export const PYPI_FEED = 'https://pypi.org/pypi/code-puppy/json'
const SAFE_VERSION = /^[0-9][0-9A-Za-z.+-]{0,40}$/
const UV_TIMEOUT_MS = 10 * 60_000
const OUTPUT_TAIL = 4000

/** Run uv (its full path) with `args`; resolves to { code, output }. */
export function uvRunner(uvPath, extraEnv = {}) {
  return (args) =>
    new Promise((resolve) => {
      if (!uvPath) return resolve({ code: -1, output: 'uv isn\u2019t installed (it installs Code Puppy).' })
      let output = ''
      const child = spawn(uvPath, args, { windowsHide: true, env: { ...process.env, ...extraEnv } })
      const keep = (chunk) => (output = (output + chunk).slice(-OUTPUT_TAIL))
      child.stdout?.on('data', keep)
      child.stderr?.on('data', keep)
      const timer = setTimeout(() => child.kill(), UV_TIMEOUT_MS)
      child.on('error', (error) => resolve({ code: -1, output: String(error?.message ?? error) }))
      child.on('close', (code) => {
        clearTimeout(timer)
        resolve({ code: code ?? -1, output })
      })
    })
}

/** The newest stable release in a PyPI JSON answer (yanked and pre-releases left out), and all of them. */
export function releasesOf(feed) {
  const versions = Object.entries(feed?.releases ?? {})
    .filter(([version, files]) => isVersion(version) && SAFE_VERSION.test(version) && Array.isArray(files) && files.length && !files.every((file) => file?.yanked))
    .map(([version]) => version)
    .sort(compareVersions)
  const stable = versions.filter((version) => !isPrerelease(version))
  return { latest: stable.at(-1) ?? null, versions }
}

export class CodePuppyUpdates {
  #engine
  #installed
  #runUv
  #readFeed
  #file

  /**
   * `engine`: Engine (stopped and started around an install). `installed()`:
   * what's on disk (installed.js). `runUv(args)`: see uvRunner. `readFeed()`:
   * the PyPI JSON. `stateDir`: where the version before the last install is remembered.
   */
  constructor({ engine, installed, runUv, readFeed, stateDir }) {
    this.#engine = engine
    this.#installed = installed
    this.#runUv = runUv
    this.#readFeed = readFeed
    this.#file = path.join(stateDir, 'code-puppy-updates.json')
  }

  /** The version to go back to (the one before the last install from here), or null. */
  get previous() {
    return readJsonFile(this.#file, { isValid: (data) => typeof data?.previous === 'string' })?.previous ?? null
  }

  /** { installed, pax, latest, newer, advice: { verified, allowed, reason }, previous } */
  async check() {
    let feed
    try {
      feed = await this.#readFeed()
    } catch (error) {
      throw new UpdateError(`The list of Code Puppy versions couldn\u2019t be fetched: ${error?.message ?? error}`)
    }
    const { latest } = releasesOf(feed)
    const { codePuppy, pax } = this.#installed()
    return {
      installed: codePuppy,
      pax,
      latest,
      newer: Boolean(latest && (!codePuppy || compareVersions(latest, codePuppy) > 0)),
      advice: latest ? updateAdvice(latest) : null,
      previous: this.previous,
    }
  }

  /**
   * Install exactly `version`. `confirmedUnverified` must be true for a
   * version this Workshop wasn't checked with. Resolves to
   * { succeeded, version (now installed), previous, output, engine (its state) }.
   * (Not `ok`: that name is the IPC answer's own.)
   */
  async install(version, { confirmedUnverified = false } = {}) {
    if (typeof version !== 'string' || !SAFE_VERSION.test(version) || !isVersion(version)) throw new UpdateError('That isn\u2019t a Code Puppy version.')
    const advice = updateAdvice(version)
    if (!advice.allowed) throw new UpdateError(advice.reason)
    if (!advice.verified && !confirmedUnverified) throw new UpdateError(advice.reason)
    const before = this.#installed().codePuppy
    this.#engine.stop() // its program is locked while it runs
    const run = await this.#runUv(['tool', 'install', `code-puppy==${version}`, '--force'])
    const after = this.#installed().codePuppy
    if (before && before !== after) writeJsonFile(this.#file, { previous: before })
    const engine = await this.#engine.start()
    return { succeeded: run.code === 0 && after === version && engine.state === 'ready', version: after, previous: this.previous, output: run.output, engine: engine.state }
  }

  /** Go back to the version before the last install (it ran with this Workshop before, so no extra question). */
  async rollback() {
    const previous = this.previous
    if (!previous) throw new UpdateError('There is no earlier version to go back to.')
    return this.install(previous, { confirmedUnverified: true })
  }
}
