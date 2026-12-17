// What the About dialog shows and does: the Workshop's and Code Puppy's
// versions, whether this Code Puppy was checked with this Workshop (compat.js),
// updates (updates.js), and Code Puppy's own page as a fallback.
import { readFileSync } from 'node:fs'
import { MANIFEST } from './compat.js'
import { WIRE_PROTOCOL } from './client.js'
import { ADAPTER_ID } from './adapters/web-v2.js'
import { readJsonFile } from '../json-file.js'
import { updateAdvice } from './compat.js'

export class About {
  #workshopVersion
  #engine
  #ask
  #openWindow
  updates

  /**
   * `ask(options)`: a Windows question, true for its first button.
   * `openWindow(url)`: open Code Puppy's own page in a window of its own.
   */
  constructor({ workshopVersion, engine, updates, ask, openWindow }) {
    this.#workshopVersion = workshopVersion
    this.#engine = engine
    this.updates = updates
    this.#ask = ask
    this.#openWindow = openWindow
  }

  describe() {
    const { state, compat, versions } = this.#engine.state
    return {
      workshop: this.#workshopVersion,
      codePuppy: versions.running || versions.codePuppy,
      pax: versions.pax,
      engineState: state,
      compat: compat ?? null,
      protocol: WIRE_PROTOCOL,
      adapter: ADAPTER_ID,
      checkedWith: MANIFEST.verified.map((row) => row.codePuppy),
      minimum: MANIFEST.minimum,
      previous: this.updates.previous,
      canOpenEnginePage: this.#engine.pageUrl() !== null,
    }
  }

  /** Ask before installing `version`; `rollback`: it's the version before. */
  confirmInstall(version, confirmedUnverified, rollback = false) {
    const advice = updateAdvice(version)
    const unverified = !advice.verified
    if (unverified && !confirmedUnverified) return false
    return this.#ask({
      type: unverified ? 'warning' : 'question',
      title: rollback ? 'Go back to an earlier Code Puppy' : 'Update Code Puppy',
      message: `${rollback ? 'Go back to' : 'Install'} Code Puppy ${version}?`,
      detail:
        'Code Puppy stops while it is installed (with uv), then starts again. Chats and settings stay as they are.' +
        (unverified ? `\n\n${version} hasn\u2019t been checked with this Workshop. Things that don\u2019t answer the way the Workshop expects will be hidden, and Code Puppy\u2019s own page can be opened instead.` : ''),
      buttons: [rollback ? 'Go back' : 'Install', 'Cancel'],
    })
  }

  openEnginePage() {
    const url = this.#engine.pageUrl()
    if (!url) return false
    this.#openWindow(url)
    return true
  }
}

/** PyPI's JSON, or (test copies only) a saved answer from a file. */
export function feedReader({ fetchImpl = globalThis.fetch, testFeedFile = null, url }) {
  if (testFeedFile) return async () => readJsonFile(testFeedFile, { isValid: (data) => typeof data?.releases === 'object' }) ?? JSON.parse(readFileSync(testFeedFile, 'utf8'))
  return async () => {
    const response = await fetchImpl(url, { headers: { accept: 'application/json' } })
    if (!response.ok) throw new Error(`PyPI answered ${response.status}`)
    return response.json()
  }
}
