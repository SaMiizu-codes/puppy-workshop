// Everything the puppy did while writing ONE reply, in the order it happened.
// Pure: no Electron, no files, so it's easy to unit test.
//
// Entries (every one has `id`, `kind` and `at`, an ISO time):
//   thought     { text }                      Claude's own thinking notes
//   reasoning   { text, nextSteps }           Code Puppy's "share your reasoning" summaries
//   tool        { title, toolKind, status, command, paths, problem, output }
//                                             output: an edit's diff or a command's output
//                                             (shown live, never saved in the notebook)
//   permission  { title, detail, answer, answerLabel }   answer: null (waiting) | allowed | declined | cancelled
//   (Chats from 0.1.3-0.1.4 may also hold `trusted` entries from the old
//   Trusted coding; nothing records them any more, the window still shows them.)
//   error       { text }                      technical details of a problem
//   stopped     {}                            the user pressed Stop

export const LIMITS = Object.freeze({
  entries: 300,
  title: 120,
  command: 300,
  path: 260,
  paths: 5,
  problem: 300,
  reasoning: 4000,
  nextSteps: 2000,
  permissionDetail: 160,
  error: 2000,
  output: 4100, // change-preview.js already trims it to about 4000
})

export const clip = (text, max) => {
  const value = String(text ?? '')
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

const firstLine = (text) => String(text ?? '').split('\n')[0]

export class TurnActivity {
  #entries = []
  #now
  #nextId = 1
  #byToolCall = new Map() // tool call id -> entry id
  #byPermission = new Map() // permission request id -> entry id

  constructor({ now = () => new Date() } = {}) {
    this.#now = now
  }

  get entries() {
    return this.#entries.map((entry) => ({ ...entry }))
  }

  /** A piece of a thinking note. Pieces that arrive back to back join up into one note. */
  thought(text) {
    const last = this.#entries.at(-1)
    if (last?.kind === 'thought') return this.#change(last.id, { text: last.text + text })
    return this.#add({ kind: 'thought', text })
  }

  /** A tool call started or changed. Reasoning summaries come through here too. */
  tool(event) {
    const known = this.#byToolCall.get(event.id)
    if (known) {
      const entry = this.#find(known)
      const changes = { status: event.status ?? entry.status }
      if (entry.kind === 'tool') {
        if (event.title) changes.title = clip(event.title, LIMITS.title)
        if (event.problem) changes.problem = clip(event.problem, LIMITS.problem)
        if (event.command) changes.command = clip(event.command, LIMITS.command)
        if (event.paths?.length) changes.paths = cleanPaths(event.paths)
        if (event.output) changes.output = clip(event.output, LIMITS.output)
      }
      return this.#change(known, changes)
    }
    const entry = event.reasoning
      ? {
          kind: 'reasoning',
          text: clip(event.reasoning.text, LIMITS.reasoning),
          nextSteps: clip(event.reasoning.nextSteps, LIMITS.nextSteps),
          status: event.status ?? null,
        }
      : {
          kind: 'tool',
          title: clip(event.title ?? 'A tool', LIMITS.title),
          toolKind: event.kind ?? null,
          status: event.status ?? null,
          command: clip(event.command ?? '', LIMITS.command),
          paths: cleanPaths(event.paths),
          problem: clip(event.problem ?? '', LIMITS.problem),
          output: clip(event.output ?? '', LIMITS.output),
        }
    const added = this.#add(entry)
    if (added) this.#byToolCall.set(event.id, added.id)
    return added
  }

  permissionAsked(request) {
    const added = this.#add({
      kind: 'permission',
      title: clip(request.title, LIMITS.title),
      detail: clip(firstLine(request.detail), LIMITS.permissionDetail),
      answer: null,
      answerLabel: '',
    })
    if (added) this.#byPermission.set(request.id, added.id)
    return added
  }

  permissionAnswered({ id, answer, label = '' }) {
    const known = this.#byPermission.get(id)
    return known ? this.#change(known, { answer, answerLabel: clip(label, LIMITS.title) }) : null
  }

  error(text) {
    return this.#add({ kind: 'error', text: clip(text, LIMITS.error) })
  }

  stopped() {
    return this.#add({ kind: 'stopped' })
  }

  #add(fields) {
    if (this.#entries.length >= LIMITS.entries) return null // a runaway turn can't bloat the notebook
    const entry = { id: `a${this.#nextId++}`, at: this.#now().toISOString(), ...fields }
    this.#entries.push(entry)
    return { ...entry }
  }

  #find(id) {
    return this.#entries.find((entry) => entry.id === id)
  }

  #change(id, changes) {
    const index = this.#entries.findIndex((entry) => entry.id === id)
    this.#entries[index] = { ...this.#entries[index], ...changes }
    return { ...this.#entries[index] }
  }
}

function cleanPaths(paths) {
  return (paths ?? []).slice(0, LIMITS.paths).map((path) => clip(path, LIMITS.path))
}

/**
 * The notebook copy of a turn's entries. Thinking notes are NOT copied: Code
 * Puppy already saves them, so only a placeholder (with the note's length, to
 * help line things back up) marks where each one was. A step's output (an
 * edit's diff, a command's output) isn't kept either: it's only for watching
 * live. Everything else is already trimmed to safe, short summaries by
 * TurnActivity.
 */
export function toNotebookEntries(entries) {
  return entries.map(({ id, output, ...entry }) =>
    entry.kind === 'thought' ? { kind: 'thought', at: entry.at, chars: entry.text.length } : entry,
  )
}
