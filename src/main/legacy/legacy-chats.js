// Chats from the old Workshop (0.1.x on Code Puppy 0.0.x), kept where that
// Workshop's Code Puppy saved them:
//   <data folder>/code-puppy-storage/cache/code_puppy/autosaves/acp/sess_<16 hex>.json
// with `_meta.json` and `_acp.json` beside each. Code Puppy 1.0 never looks
// there, so the Workshop shows them itself, read-only, and can hand a COPY to
// Code Puppy 1.0's own importer (`/resume puppy NAME`) to continue one.
//
// The originals are never written, moved or deleted: this module only reads
// them, and the import writes a copy under a new name in Code Puppy's own
// import folder.
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { FLAVOUR } from '../flavour.js'
import { FriendlyError } from '../friendly-error.js'

export class LegacyError extends FriendlyError {}

/** The old Workshop's chat ids (0.0.x ACP session ids). Code Puppy 1.0's are UUIDs. */
export const LEGACY_ID = /^sess_[0-9a-f]{16}$/
export const LEGACY_FOLDER = path.join('code-puppy-storage', 'cache', 'code_puppy', 'autosaves', 'acp')
/** The copy handed to Code Puppy 1.0 is named this: it can't clash with anything Code Puppy wrote itself. */
export const importName = (id) => `workshop-${id}`
const ENCODING = 'pydantic-ai-messages'

// How Code Puppy 0.0.x wrote a dropped item into the saved text (from Workshop 0.1.8's prompt-blocks.js).
const LINK_PART = /\n\n\[Referenced resource: (.+) \((file:\/\/\/\S+)\)\]$/
const CONTEXT_START = '\n\n<context uri='
const CONTEXT_END = '\n</context>'
const CONTEXT_HEADER = /^<context uri=(?:'(file:\/\/\/[^'\n]+)'|"(file:\/\/\/[^"\n]+)")>\n/
const MAX_DROPS = 50
// What Workshop 0.1.3/0.1.4 put in front of some messages (a project map, or a note it was switched off).
const { messageLabel: MESSAGE_LABEL, mapOpenings: MAP_OPENINGS } = FLAVOUR.oldWorkshop ?? { messageLabel: null, mapOpenings: [] }

function nameFromUri(uri) {
  try {
    return path.win32.basename(decodeURIComponent(new URL(uri).pathname)) || uri
  } catch {
    return uri
  }
}

function lastDropped(text) {
  const link = LINK_PART.exec(text)
  if (link) return { rest: text.slice(0, link.index), item: { name: link[1] } }
  if (!text.endsWith(CONTEXT_END)) return null
  const start = text.lastIndexOf(CONTEXT_START)
  const header = start < 0 ? null : CONTEXT_HEADER.exec(text.slice(start + 2))
  return header ? { rest: text.slice(0, start), item: { name: nameFromUri(header[1] ?? header[2]) } } : null
}

/** A saved message split into what was typed and what was dropped in (0.0.x's format): { text, dropped: [{ name }] }. */
export function readOldDropped(saved) {
  let text = String(saved ?? '')
  const dropped = []
  for (let found = lastDropped(text); found && dropped.length < MAX_DROPS; found = lastDropped(text)) {
    dropped.unshift(found.item)
    text = found.rest
  }
  return { text, dropped }
}

/** The words typed, without a project map an older Workshop put in front ({ text, hadMap }). Display only. */
export function withoutOldMap(text) {
  const cut = MESSAGE_LABEL ? text.indexOf(MESSAGE_LABEL) : -1
  if (cut < 0 || !MAP_OPENINGS.some((opening) => text.startsWith(opening))) return { text, hadMap: false }
  return { text: text.slice(cut + MESSAGE_LABEL.length), hadMap: true }
}

const promptText = (content) =>
  typeof content === 'string' ? content : Array.isArray(content) ? content.filter((part) => typeof part === 'string').join('') : ''

/**
 * A 0.0.x envelope's messages as the replay transcript the Workshop already
 * understands ([{ role: 'user', text, dropped? } | { role: 'puppy', text, activity }]),
 * the same way 0.0.x replayed them: the user's prompts; the puppy's words; his
 * thinking and tool calls as activity. The old harness's own prompts and
 * tool results are left out.
 */
export function transcriptOfEnvelope(envelope) {
  if (envelope?.encoding !== ENCODING || !Array.isArray(envelope.messages)) return []
  const transcript = []
  const puppy = () => {
    const last = transcript.at(-1)
    if (last?.role === 'puppy') return last
    const entry = { role: 'puppy', text: '', activity: [] }
    transcript.push(entry)
    return entry
  }
  for (const message of envelope.messages) {
    for (const part of message?.parts ?? []) {
      const kind = part?.part_kind
      if (message.kind === 'request' && kind === 'user-prompt') {
        const text = promptText(part.content)
        if (!text) continue
        const { text: typed, dropped } = readOldDropped(text)
        transcript.push({ role: 'user', text: typed, ...(dropped.length ? { dropped } : {}) })
      } else if (message.kind === 'response' && kind === 'text' && typeof part.content === 'string') {
        puppy().text += part.content
      } else if (message.kind === 'response' && kind === 'thinking' && typeof part.content === 'string' && part.content) {
        puppy().activity.push({ kind: 'thought', text: part.content })
      } else if (message.kind === 'response' && kind === 'tool-call') {
        puppy().activity.push({ kind: 'tool', title: String(part.tool_name ?? 'tool') })
      }
    }
  }
  return transcript
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))

export class LegacyChats {
  #folder

  /** `dataDir`: the Workshop's data folder (the old chats are inside it). */
  constructor({ dataDir }) {
    this.#folder = path.join(dataDir, LEGACY_FOLDER)
  }

  #file(id, suffix = '') {
    if (!LEGACY_ID.test(String(id))) return null
    return path.join(this.#folder, `${id}${suffix}.json`)
  }

  /** Is this one of the old Workshop's chats, still on disk? */
  has(id) {
    const file = this.#file(id)
    return Boolean(file && existsSync(file))
  }

  /** Its transcript (see transcriptOfEnvelope). Throws LegacyError if it can't be read. */
  transcript(id) {
    const file = this.#file(id)
    if (!file || !existsSync(file)) throw new LegacyError('This chat from the old Workshop isn\u2019t on this computer any more.')
    try {
      return transcriptOfEnvelope(readJson(file))
    } catch {
      throw new LegacyError('This chat from the old Workshop couldn\u2019t be read. Its file was left exactly as it is.')
    }
  }

  /**
   * Put a COPY where Code Puppy 1.0 imports 0.0.x chats from (`autosavesDir`,
   * its cache folder's `autosaves`), with a fresh `_meta.json` naming its
   * title and the project `folder` it belongs to (Code Puppy only resumes a
   * chat in its own folder). The copy is byte for byte; the meta is UTF-8
   * without a BOM (with one, Code Puppy ignores it). Returns the name to pass
   * to `/resume puppy`. Importing twice reuses the same copy.
   */
  prepareImport(id, { autosavesDir, folder, title, now = new Date() }) {
    const source = this.#file(id)
    if (!source || !existsSync(source)) throw new LegacyError('This chat from the old Workshop isn\u2019t on this computer any more.')
    const name = importName(id)
    mkdirSync(autosavesDir, { recursive: true })
    const copy = path.join(autosavesDir, `${name}.json`)
    if (!existsSync(copy) || !readFileSync(copy).equals(readFileSync(source))) copyFileSync(source, copy)
    let count = 0
    try {
      count = readJson(source).messages?.length ?? 0
    } catch {}
    const meta = { title, timestamp: now.toISOString().slice(0, 19), message_count: count, scope_key: realpathSync.native(folder) }
    writeFileSync(path.join(autosavesDir, `${name}_meta.json`), JSON.stringify(meta, null, 2), { encoding: 'utf8' })
    return name
  }
}
