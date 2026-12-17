import { EventEmitter } from 'node:events'
import { ConversationEvents } from '../shared/channels.js'
import { Delivery } from '../shared/delivery.js'
import { DROP_ONLY_TEXT } from '../shared/drops.js'
import { friendlyError as explainError } from '../shared/friendly-errors.js'
import { PICTURE_ONLY_TEXT } from '../shared/pictures.js'
import { promptFingerprint } from './activity/activity-notebook.js'
import { recordTurn } from './activity/recorder.js'
import { restoreActivity } from './activity/restore.js'
import { toNotebookEntries } from './activity/turn-activity.js'
import { readDroppedPaths } from './engine/dropped-text.js'
import { checkDroppedPath } from './files/dropped.js'
import { FriendlyError } from './friendly-error.js'
import { readOldDropped, withoutOldMap } from './legacy/legacy-chats.js'

export class ConversationError extends FriendlyError {}

/** Something odd about an opened chat (the renderer turns these into friendly words). */
export const Problems = Object.freeze({
  // It had saved turns, but Code Puppy can't find or read them. Read-only, so
  // a damaged save file is never written over.
  MISSING: 'missing',
  // Closed before its first reply was ever saved, so there's nothing to lose:
  // it can carry on as normal.
  INTERRUPTED: 'interrupted',
  // A chat from the old Workshop (Code Puppy 0.0.x): shown read-only from its
  // original file until it is continued in Code Puppy 1.0 (continueLegacy).
  LEGACY: 'legacy',
})

const LEGACY_READ_ONLY = 'This chat is from the old Workshop, so it can only be read here. Choose “Continue with Code Puppy 1.0” to keep going: the original stays exactly as it is.'
const NO_LEGACY_DELETE = 'Chats from the old Workshop can be archived, not deleted, so their originals always stay safe.'

/** Thrown before anything went to Code Puppy, so it provably wasn't sent. */
const notSubmitted = (error) => Object.assign(error, { delivery: Delivery.NOT_SUBMITTED })

/** A new chat that starts with only pictures is called this. */
export const PICTURES_TITLE = 'Pictures to discuss'
/** A new chat that starts with only dropped files or folders is called this. */
export const DROPS_TITLE = 'Files to discuss'
const NOTHING_DROPPED = Object.freeze({ blocks: [], grants: [] })

/** A replayed message of the user's with what was dropped in split off as `dropped` ([{ name }]). */
function showDropped(message) {
  if (message.role !== 'user') return message
  const { text, dropped } = readDroppedPaths(message.text)
  return dropped.length ? { ...message, text, dropped } : message
}

const hideFillerText = (message) =>
  message.role === 'user' && message.dropped && message.text === DROP_ONLY_TEXT ? { ...message, text: '' } : message

/**
 * The pictures a replayed message was sent with (its notebook page
 * remembers which), each as { id, url } (url null: the kept copy is gone).
 * A message that was only pictures shows no words.
 */
function showPictures(message, pictures) {
  const { pictureIds, ...plain } = message
  if (!pictureIds?.length) return plain
  const shown = pictureIds.map((id) => ({ id, url: pictures?.dataUrl(id) ?? null }))
  return { ...plain, text: plain.text === PICTURE_ONLY_TEXT ? '' : plain.text, pictures: shown }
}

/** For callers (tests) that don't pick a folder: new chats start wherever the connection already points. */
const STAY_PUT = Object.freeze({ prepare: async () => {} })

const outcomeOf = (stopReason) => (stopReason === 'cancelled' ? 'stopped' : stopReason === 'refusal' ? 'failed' : 'done')

/** Technical details of a thrown error, for the puppy's Thoughts and the diagnostic log. */
function technicalDetail(error, puppyState) {
  const lines = [error?.message ?? String(error)]
  if (error?.code !== undefined) lines.push(`Error code: ${error.code}`)
  if (error?.data !== undefined) lines.push(`Error data: ${JSON.stringify(error.data)}`)
  lines.push(`Code Puppy status: ${puppyState.status}${puppyState.detail ? ` (${puppyState.detail})` : ''}`)
  return lines.join('\n')
}

/**
 * Saved chats, per project. Code Puppy stores each conversation itself; this
 * joins that up with the Workshop's ChatIndex (titles, dates, which project).
 *
 * Before a chat is opened or sent into, `placement` (engine/folder-placement.js)
 * says which folder new chats start in.
 *
 * Safety rules:
 *   - a chat is only ever opened through the project it belongs to, and only
 *     if it's in the index;
 *   - a chat whose saved history can't be found is shown read-only, never
 *     written to, so a damaged save can't be overwritten by accident;
 *   - nothing is ever deleted.
 *
 * The puppy's Thoughts: while a reply is written, what the puppy does is recorded and
 * emitted live; once the turn has been delivered, the lightweight parts go
 * in the activity notebook, and reopening the chat puts them back together
 * with the thinking notes Code Puppy saved (see activity/restore.js).
 *
 * Emits ConversationEvents.SAVED { conversation, isNew } whenever a chat is
 * started or one of its turns ends, and ConversationEvents.ACTIVITY
 * { entry } for each new or changed entry in the reply being written.
 */
export class Conversations extends EventEmitter {
  #puppy
  #index
  #notebook
  #projects
  #placement
  #pictures
  #legacy
  #legacyAutosaves
  #folderOf
  #writable = new Set() // chats checked safe to send into (see #ensureWritable)
  #log
  #now

  /**
   * `legacy`: the old Workshop's chats (legacy/legacy-chats.js), or null.
   * `legacyAutosaves`: where Code Puppy 1.0 imports 0.0.x chats from.
   * `folderOf(projectId)`: the folder a project's chats run in.
   */
  constructor({ puppy, index, notebook, projects, placement = STAY_PUT, pictures = null, legacy = null, legacyAutosaves = null, folderOf = () => null, log = console, now = () => new Date() }) {
    super()
    this.#puppy = puppy
    this.#index = index
    this.#notebook = notebook
    this.#projects = projects
    this.#placement = placement
    this.#pictures = pictures
    this.#legacy = legacy
    this.#legacyAutosaves = legacyAutosaves
    this.#folderOf = folderOf
    this.#log = log
    this.#now = now
  }

  /** A project's chats, newest first; archived ones only when asked. Each says whether it is from the old Workshop (`legacy`). */
  list(projectId, { archived = false } = {}) {
    this.#requireProject(projectId)
    return this.#index
      .list(projectId)
      .filter((entry) => archived || !entry.archived)
      .map((entry) => ({ ...entry, legacy: this.#isLegacy(entry) }))
  }

  /** Chats whose title matches, or whose words Code Puppy's own search finds. */
  async search(projectId, query) {
    const wanted = String(query ?? '').trim().toLowerCase()
    const chats = this.list(projectId, { archived: true })
    if (!wanted) return chats
    let found = new Set()
    try {
      found = await this.#puppy.searchSessions(wanted)
    } catch (error) {
      this.#log.warn('[chats] search by content unavailable', error?.message ?? error)
    }
    return chats.filter((chat) => chat.title.toLowerCase().includes(wanted) || found.has(chat.id) || (chat.importedAs && found.has(chat.importedAs)))
  }

  /** Re-open a saved chat: { conversation, messages, problem }, the puppy's messages with their activity. */
  async open(projectId, conversationId) {
    const conversation = this.#entryFor(projectId, conversationId)
    if (this.#isLegacy(conversation) && !conversation.importedAs) return this.#openLegacy(projectId, conversation)
    await this.#placement.prepare(projectId)
    let transcript
    try {
      transcript = await this.#puppy.openSession(this.#engineId(conversation))
    } catch (error) {
      this.#log.warn('[chats] could not open', conversationId, error?.message ?? error)
      throw new ConversationError('This chat couldn’t be opened just now. Please try again in a moment.')
    }
    const problem = transcript.length > 0 ? null : conversation.turns > 0 ? Problems.MISSING : Problems.INTERRUPTED
    if (problem === Problems.MISSING) this.#writable.delete(conversationId)
    else this.#writable.add(conversationId)
    return { conversation: this.#shown(conversation), messages: this.#messagesOf(transcript, conversation), problem }
  }

  /** An old Workshop chat, from its original file: read-only, with its Thoughts. */
  #openLegacy(projectId, conversation) {
    const transcript = this.#legacy.transcript(conversation.id)
    this.#writable.delete(conversation.id)
    return { conversation: this.#shown(conversation), messages: this.#messagesOf(transcript, conversation), problem: Problems.LEGACY }
  }

  /**
   * Dropped items split off first, so Thoughts pages match what was typed
   * (exactly as the old Workshop matched them); then pictures, and (old chats
   * only) a project map an older Workshop put in front of a message.
   */
  #messagesOf(transcript, conversation) {
    // A continued old chat still has its old messages in 0.0.x's dropped-item format.
    const fromOld = this.#isLegacy(conversation) && conversation.importedAs
    const typed = transcript.map((entry) => {
      if (!fromOld || entry.role !== 'user') return showDropped(entry)
      const old = readOldDropped(entry.text)
      return old.dropped.length ? { ...entry, text: old.text, dropped: old.dropped } : showDropped(entry)
    })
    return restoreActivity(typed, this.#pagesFor(conversation.id)).map((message) => {
      const shown = hideFillerText(showPictures(message, this.#pictures))
      if (shown.role !== 'user' || !this.#isLegacy(conversation)) return shown
      const { text, hadMap } = withoutOldMap(shown.text)
      return hadMap ? { ...shown, text, oldMap: true } : shown
    })
  }

  /**
   * Continue an old Workshop chat in Code Puppy 1.0: a COPY of its file goes
   * to Code Puppy's own importer, which turns it into a new conversation in
   * the chat's project folder. The original file is never touched, and the
   * chat keeps its place, title and Thoughts. Returns open()'s answer.
   */
  async continueLegacy(projectId, conversationId) {
    const conversation = this.#entryFor(projectId, conversationId)
    if (!this.#isLegacy(conversation)) throw new ConversationError('Only chats from the old Workshop need this.')
    if (!conversation.importedAs) {
      const folder = this.#folderOf(projectId)
      if (!folder || !this.#legacyAutosaves) throw new ConversationError('This chat’s project folder can’t be found, so it can’t be continued yet.')
      await this.#placement.prepare(projectId)
      let nativeId
      try {
        const name = this.#legacy.prepareImport(conversation.id, { autosavesDir: this.#legacyAutosaves, folder, title: conversation.title, now: this.#now() })
        nativeId = await this.#puppy.importLegacy(name, folder)
      } catch (error) {
        this.#log.warn('[chats] could not continue', conversationId, error?.message ?? error)
        throw new ConversationError(`Code Puppy couldn’t take this chat over: ${error?.message ?? error}. The original is unchanged.`)
      }
      const updated = this.#index.setImported(conversation.id, nativeId)
      this.emit(ConversationEvents.SAVED, { conversation: this.#shown(updated), isNew: false })
    }
    return this.open(projectId, conversationId)
  }

  async rename(projectId, conversationId, title) {
    const conversation = this.#entryFor(projectId, conversationId)
    const clean = String(title ?? '').trim()
    if (!clean) throw new ConversationError('A chat needs a name.')
    if (!this.#isLegacy(conversation) || conversation.importedAs) {
      await this.#puppy.renameSession(this.#engineId(conversation), clean).catch((error) => this.#log.warn('[chats] rename in Code Puppy', error?.message ?? error))
    }
    return this.#saved(this.#index.rename(conversation.id, clean))
  }

  async archive(projectId, conversationId, archived) {
    const conversation = this.#entryFor(projectId, conversationId)
    if (!this.#isLegacy(conversation) || conversation.importedAs) {
      await this.#puppy.archiveSession(this.#engineId(conversation), archived).catch((error) => this.#log.warn('[chats] archive in Code Puppy', error?.message ?? error))
    }
    return this.#saved(this.#index.setArchived(conversation.id, archived))
  }

  /** Delete a chat for good (main asks Windows first). Old Workshop chats can't be: their originals stay safe. */
  async remove(projectId, conversationId) {
    const conversation = this.#entryFor(projectId, conversationId)
    if (this.#isLegacy(conversation)) throw new ConversationError(NO_LEGACY_DELETE)
    try {
      await this.#puppy.deleteSession(conversation.id)
    } catch (error) {
      throw new ConversationError(`Code Puppy couldn’t delete this chat: ${error?.message ?? error}`)
    }
    this.#index.remove(conversation.id)
    this.#writable.delete(conversation.id)
    this.emit(ConversationEvents.REMOVED, { projectId, conversationId })
    return { removed: true }
  }

  // ---------- Code Puppy's own switches and actions on a chat ----------

  /** A chat's plan mode (Code Puppy keeps it per chat); `on` changes it first. true / false / null. */
  planMode(projectId, conversationId, on = undefined) {
    const id = this.#changeable(projectId, conversationId)
    return this.#engineCall(() => this.#puppy.planMode(id, on), 'change plan mode')
  }

  /**
   * Fork a chat: Code Puppy copies the conversation; it gets its own card
   * ("Fork of \u2026") in the same project, and its Thoughts pages come along.
   */
  async fork(projectId, conversationId) {
    const conversation = this.#entryFor(projectId, conversationId)
    const id = this.#changeable(projectId, conversationId)
    const forkId = await this.#engineCall(() => this.#puppy.fork(id), 'fork this chat')
    for (const page of this.#pagesFor(conversation.id)) {
      try {
        this.#notebook.addTurn(forkId, page)
      } catch (error) {
        this.#log.warn('[chats] could not copy a Thoughts page to the fork', error?.message ?? error)
      }
    }
    const shown = this.#shown(this.#index.startFork({ id: forkId, from: conversation.id }))
    this.emit(ConversationEvents.SAVED, { conversation: shown, isNew: false })
    return { conversation: shown }
  }

  // ---------- what a chat changed, and its repository (Code Puppy's own routes) ----------

  /** The chat as Code Puppy knows it, for its Changes panel; refused for old chats not yet continued. */
  #changeable(projectId, conversationId) {
    const conversation = this.#entryFor(projectId, conversationId)
    if (this.#isLegacy(conversation) && !conversation.importedAs) throw new ConversationError(LEGACY_READ_ONLY)
    return this.#engineId(conversation)
  }

  #engineCall(run, what) {
    return run().catch((error) => {
      throw new ConversationError(`Code Puppy couldn\u2019t ${what}: ${error?.message ?? error}`)
    })
  }

  /** `scope`: turn | session | uncommitted | branch. */
  changes(projectId, conversationId, scope) {
    const id = this.#changeable(projectId, conversationId)
    return this.#engineCall(() => this.#puppy.changes(id, scope), 'list the changes')
  }

  gitStatus(projectId, conversationId) {
    const id = this.#changeable(projectId, conversationId)
    return this.#engineCall(() => this.#puppy.gitStatus(id), 'read the repository')
  }

  draftCommit(projectId, conversationId, files) {
    const id = this.#changeable(projectId, conversationId)
    return this.#engineCall(() => this.#puppy.draftCommit(id, files), 'draft a commit message')
  }

  commit(projectId, conversationId, message, files) {
    const id = this.#changeable(projectId, conversationId)
    return this.#engineCall(() => this.#puppy.commit(id, message, files), 'commit')
  }

  push(projectId, conversationId, confirmed) {
    const id = this.#changeable(projectId, conversationId)
    return this.#engineCall(() => this.#puppy.push(id, confirmed), 'push')
  }

  #saved(entry) {
    const conversation = this.#shown(entry)
    this.emit(ConversationEvents.SAVED, { conversation, isNew: false })
    return { conversation }
  }

  #isLegacy(entry) {
    return Boolean(this.#legacy?.has(entry.id))
  }

  /** The id Code Puppy knows a chat by (an old Workshop chat that was continued: its continuation). */
  #engineId(entry) {
    return entry.importedAs ?? entry.id
  }

  #shown(entry) {
    return { ...entry, legacy: this.#isLegacy(entry) }
  }

  /** Code Puppy's models: { models: [{ value, name }], current, global: true }. */
  async models() {
    return this.#puppy.modelChoices()
  }

  /**
   * Switch Code Puppy's model, the native way (`/model NAME` in the chat being
   * looked at, or Code Puppy's default session for a new chat). Native
   * behaviour, said plainly in the window: it is also the default for new
   * chats and PowerShell. Never switched by itself.
   */
  async setModel(projectId, conversationId, model) {
    this.#checkWhere(projectId, conversationId)
    if (!model) throw new ConversationError('Pick a model from the list.')
    try {
      return await this.#puppy.applySetting(conversationId, 'model', model)
    } catch (error) {
      throw new ConversationError(`Code Puppy couldn\u2019t switch to ${model}: ${error?.message ?? error}`)
    }
  }

  /** Code Puppy's completions for what's typed in a chat (or a new chat when `conversationId` is null). */
  async complete(conversationId, text) {
    return this.#puppy.complete(conversationId, text)
  }

  /** Code Puppy's agents: { agents: [{ name, display, description }], current, global: true }. */
  async agents() {
    return this.#puppy.agentChoices()
  }

  /** Switch Code Puppy's agent (`/agent NAME`). Native: it is one setting for every chat, here and in PowerShell. */
  async setAgent(projectId, conversationId, agent) {
    this.#checkWhere(projectId, conversationId)
    if (!agent) throw new ConversationError('Pick an agent from the list.')
    try {
      return await this.#puppy.applySetting(conversationId, 'agent', agent)
    } catch (error) {
      throw new ConversationError(`Code Puppy couldn\u2019t switch to that agent: ${error?.message ?? error}`)
    }
  }

  /**
   * Send into a saved chat, or start a new one when conversationId is null.
   * Text goes exactly as typed, slash commands included (they are Code
   * Puppy's own). `pictures` (their bytes) are checked and kept (see
   * pictures/picture-store.js) and go with the message; so do `drops` (full
   * paths of dropped files and folders, each checked to exist). Errors carry
   * `delivery` (see shared/delivery.js).
   */
  async send(projectId, conversationId, typed, { pictures = [], drops = [] } = {}) {
    const text = typed || (pictures.length ? PICTURE_ONLY_TEXT : drops.length ? DROP_ONLY_TEXT : '')
    let kept
    let dropped
    try {
      this.#requireProject(projectId)
      if (pictures.length && !this.#pictures) throw new ConversationError('Pictures can\u2019t be sent here.')
      kept = pictures.map((bytes) => this.#pictures.keep(bytes))
      await this.#placement.prepare(projectId)
      if (conversationId) await this.#ensureWritable(projectId, conversationId)
      dropped = drops.length ? await this.#prepareDrops(drops) : NOTHING_DROPPED
    } catch (error) {
      throw notSubmitted(error)
    }
    const pictureIds = kept.map((picture) => picture.id)
    let id = conversationId
    const entry = conversationId ? this.#index.get(conversationId) : null
    const recording = recordTurn(this.#puppy, {
      now: this.#now,
      onEntry: (entry) => this.emit(ConversationEvents.ACTIVITY, { entry }),
    })
    let result
    try {
      result = await this.#puppy.sendMessage(text, {
        sessionId: entry ? this.#engineId(entry) : null,
        pictures: kept.map(({ mimeType, data }) => ({ mimeType, data })),
        blocks: dropped.blocks,
        onSessionStarted: (newId) => {
          id = newId
          this.#writable.add(newId)
          const firstMessage = typed || (pictures.length ? PICTURES_TITLE : DROPS_TITLE)
          this.emit(ConversationEvents.SAVED, { conversation: this.#shown(this.#index.start({ id: newId, projectId, firstMessage })), isNew: true })
        },
      })
    } catch (error) {
      recording.note(recording.activity.error(technicalDetail(error, this.#puppy.state)))
      // Only turns that reached Code Puppy get a page: a page for a message that
      // was never delivered could get matched to the same message sent again.
      if (id && error?.delivered) {
        this.#index.addDropped(id, dropped.grants)
        const technical = error?.message ?? ''
        this.#savePage(id, text, { outcome: 'failed', friendlyError: explainError(technical).message, errorDetail: technical, pictureIds }, recording.activity)
      }
      throw error
    } finally {
      recording.stop()
    }

    const outcome = outcomeOf(result.stopReason)
    if (outcome === 'stopped') recording.note(recording.activity.stopped())
    // In plain words, with what can be done (shared/friendly-errors.js); the window shows the technical text on request.
    const technical = result.failureNotice || 'The run failed without saying why.'
    const explained = outcome === 'failed' ? explainError(technical, { now: this.#now() }) : null
    const failure = explained ? { friendly: explained.message, detail: technical, notice: result.command ? '' : result.failureNotice } : null
    if (failure) {
      recording.note(
        recording.activity.error(result.failureNotice ? `Code Puppy said: ${result.failureNotice.trim()}` : 'Code Puppy ended this reply early without saying why.'),
      )
    }
    // Finished, stopped or failed: Code Puppy has saved the turn either way
    // (unless Stop came before the message was even delivered).
    if (result.delivered) {
      this.#index.addDropped(id, dropped.grants)
      this.#savePage(id, text, { outcome, friendlyError: failure?.friendly, errorDetail: failure?.detail, pictureIds }, recording.activity)
    }
    const updated = result.delivered ? this.#index.finishTurn(id, { stopped: outcome === 'stopped' }) : this.#index.get(id)
    if (updated) this.emit(ConversationEvents.SAVED, { conversation: this.#shown(updated), isNew: false })
    return { ...result, conversationId: id, failure }
  }

  /**
   * Check every dropped path (it exists, it's a file or a folder) and pass it
   * on the native way: its path in the message, which Code Puppy's own tools
   * then read. { blocks: [{ path }], grants: what the chat index remembers }.
   */
  async #prepareDrops(paths) {
    const blocks = []
    const grants = []
    for (const given of paths) {
      const drop = await checkDroppedPath(given)
      if (!drop.ok) throw new ConversationError(`\u201c${drop.name}\u201d can\u2019t be dropped in: ${drop.reason}`)
      blocks.push({ path: drop.path })
      grants.push({ path: drop.path, kind: drop.kind })
    }
    return { blocks, grants }
  }

  /** Note a finished turn in the activity notebook. Never lets a disk hiccup break the chat. */
  #savePage(conversationId, text, { outcome, friendlyError, errorDetail = '', pictureIds = [] }, activity) {
    try {
      this.#notebook.addTurn(conversationId, {
        prompt: promptFingerprint(text),
        at: this.#now().toISOString(),
        outcome,
        ...(friendlyError ? { friendlyError } : {}),
        ...(errorDetail ? { errorDetail: String(errorDetail).slice(0, 4000) } : {}),
        ...(pictureIds.length ? { pictures: pictureIds } : {}),
        entries: toNotebookEntries(activity.entries),
      })
    } catch (error) {
      this.#log.warn('[chats] could not save activity for', conversationId, error?.message ?? error)
    }
  }

  #pagesFor(conversationId) {
    try {
      return this.#notebook.turns(conversationId)
    } catch (error) {
      this.#log.warn('[chats] could not read activity for', conversationId, error?.message ?? error)
      return []
    }
  }

  /**
   * Only send into a chat whose saved history we've checked since Code Puppy
   * last started. (Re)opening it does that check, and also reloads the puppy's
   * memory of it after a restart.
   */
  async #ensureWritable(projectId, conversationId) {
    const entry = this.#entryFor(projectId, conversationId)
    if (this.#isLegacy(entry) && !entry.importedAs) throw new ConversationError(LEGACY_READ_ONLY)
    if (this.#puppy.isOpen(this.#engineId(entry)) && this.#writable.has(conversationId)) return
    const { problem } = await this.open(projectId, conversationId)
    if (problem === Problems.MISSING) {
      throw new ConversationError('This chat’s saved pages are missing, so it can only be read. Start a new chat to keep going.')
    }
  }

  /** A chat of this project, or (conversationId null) a new chat in it. */
  #checkWhere(projectId, conversationId) {
    if (conversationId !== null) this.#entryFor(projectId, conversationId)
    else this.#requireProject(projectId)
  }

  #requireProject(projectId) {
    if (!this.#projects.has(projectId)) throw new ConversationError('That project isn’t on your shelf anymore.')
  }

  #entryFor(projectId, conversationId) {
    this.#requireProject(projectId)
    const conversation = this.#index.get(conversationId)
    if (!conversation || conversation.projectId !== projectId) {
      throw new ConversationError('That chat couldn’t be found in this project.')
    }
    return conversation
  }
}
