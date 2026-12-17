import { createHash } from 'node:crypto'
import path from 'node:path'
import { readJsonFile, writeJsonFile } from '../json-file.js'

// Code Puppy session ids look like "sess_0123abcd"; anything else never becomes a file name.
const SAFE_ID = /^[A-Za-z0-9_-]{1,100}$/
const OUTCOMES = new Set(['done', 'stopped', 'failed'])

/**
 * A short, one-way fingerprint of the message that started a turn, used to
 * line notebook pages back up with Code Puppy's saved history (where turns
 * that failed may be missing). The message itself is never stored here.
 */
export function promptFingerprint(text) {
  const normalised = String(text ?? '').replace(/\s+/g, ' ').trim()
  return createHash('sha256').update(normalised).digest('hex').slice(0, 16)
}

const isValidTurn = (turn) =>
  turn !== null &&
  typeof turn === 'object' &&
  typeof turn.prompt === 'string' &&
  OUTCOMES.has(turn.outcome) &&
  Array.isArray(turn.entries)

/**
 * The puppy's activity notebook: per chat, one page per turn with the things Code
 * Puppy's own saved history leaves out (tool details, permission answers,
 * errors, reasoning summaries, times). Lives in the Workshop's app-data
 * folder as activity/<chat id>.json. Thinking notes, chat messages, file
 * contents and diffs are never written here.
 */
export class ActivityNotebook {
  #dir
  #log

  constructor({ dir, log = console }) {
    this.#dir = dir
    this.#log = log
  }

  /** A chat's pages, oldest first ([] if it has none, or its file can't be read). */
  turns(conversationId) {
    const saved = readJsonFile(this.#fileFor(conversationId), {
      isValid: (data) => Array.isArray(data?.turns),
      log: this.#log,
    })
    return saved ? saved.turns.filter(isValidTurn) : []
  }

  /** Add one finished turn's page: { prompt, outcome, friendlyError?, entries }. */
  addTurn(conversationId, turn) {
    if (!isValidTurn(turn)) throw new TypeError('not a valid activity page')
    writeJsonFile(this.#fileFor(conversationId), { version: 1, turns: [...this.turns(conversationId), turn] })
  }

  #fileFor(conversationId) {
    if (!SAFE_ID.test(conversationId ?? '')) throw new TypeError('unexpected chat id')
    return path.join(this.#dir, `${conversationId}.json`)
  }
}
