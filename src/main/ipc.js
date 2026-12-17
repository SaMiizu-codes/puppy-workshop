import { ipcMain } from 'electron'
import {
  Channels,
  ConversationEvents,
  MAX_COPY_CHARS,
  MAX_MESSAGE_CHARS,
  MAX_RELATIVE_PATH_CHARS,
  ProviderEvents,
  PuppyEvents,
  TURN_SETTLED,
} from '../shared/channels.js'
import { FolderPicker } from './folder-picker.js'
import { FriendlyError } from './friendly-error.js'
import { ProjectError } from './project-store.js'
import { registerProviderIpc } from './providers/ipc.js'
import { sameFolder, suggestedProjectsFolder } from './projects-folder.js'
import { MAX_PICTURE_BYTES, MAX_PICTURES } from '../shared/pictures.js'
import { MAX_DROP_PATH_CHARS, MAX_DROPS } from '../shared/drops.js'
import { AGENT_NAME } from './engine/choices.js'
import { DroppedPaths } from './files/dropped.js'
import { MAX_EDIT_BYTES } from './files/text-format.js'

const MAX_PATH_CHARS = 1000
const MAX_FIELD_CHARS = 200
const MAX_ID_CHARS = 100

function requireString(value, name, maxLength) {
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new TypeError(`${name} must be a string of at most ${maxLength} characters`)
  }
  return value
}

/**
 * Copy only the fields a project form may send, checking each one, and make
 * sure the folder really came from the Windows picker.
 */
function projectInput(raw, folderField, picker, isDefaultFolder = () => false) {
  if (raw === null || typeof raw !== 'object') throw new TypeError('project details must be an object')
  const folder = requireString(raw[folderField], folderField, MAX_PATH_CHARS)
  if (!picker.wasChosen(folder) && !isDefaultFolder(folder)) throw new ProjectError('Please choose the folder with the “Choose” button first.')
  return {
    name: requireString(raw.name, 'name', MAX_FIELD_CHARS),
    color: requireString(raw.color, 'color', MAX_FIELD_CHARS),
    icon: requireString(raw.icon, 'icon', MAX_FIELD_CHARS),
    [folderField]: folder,
  }
}

/**
 * Run an action and turn its outcome into a plain { ok, ... } answer (Electron
 * mangles thrown errors). Friendly errors pass through; anything else is
 * logged and replaced by `fallback`.
 */
async function result(action, fallback, key = 'message') {
  try {
    // `ok` last: it says whether the CALL worked, whatever the answer itself holds.
    return { ...(await action()), ok: true }
  } catch (error) {
    if (error instanceof FriendlyError) return { ok: false, [key]: error.message }
    console.error('[workshop]', error)
    return { ok: false, [key]: fallback ?? error?.message ?? String(error) }
  }
}

const PROJECT_TROUBLE = 'Something went wrong saving your project. Please try again.'
const CHAT_TROUBLE = 'Your saved chats couldn’t be found just now. Please try again.'
const FILES_TROUBLE = 'The Workshop couldn’t look at those files just now. Please try again.'
const EDITOR_TROUBLE = 'Something went wrong with that file. Nothing was changed.'
const FILE_VERSION = /^[0-9a-f]{64}$/
const PLACE_TROUBLE = 'Code Puppy couldn’t get ready for this project just now.'
const TRUST_TROUBLE = 'Code Puppy couldn’t save that answer just now. Please try again.'
const MAX_LIST_OFFSET = 1_000_000

const MAX_MODEL_CHARS = 200
const MODELS_TROUBLE = 'Code Puppy couldn\u2019t list the models just now.'

const AGENTS_TROUBLE = 'Code Puppy couldn\u2019t list the agents just now.'

/** A model name. */
const requireModel = (value) => requireString(value, 'model', MAX_MODEL_CHARS)
const MAX_ANSWER_CHARS = 20_000

/**
 * An answer to one of Code Puppy's own questions: an option label (string),
 * null (declined), or { choices: { header: [labels] }, custom: { header: text }, decline }.
 * Only checked for shape: what it means is Code Puppy's business.
 */
function requireAnswer(value) {
  if (value === null) return null
  if (typeof value === 'string') return requireString(value, 'answer', MAX_FIELD_CHARS)
  if (typeof value !== 'object') throw new TypeError('an answer is a label, null, or { choices, custom, decline }')
  const choices = {}
  for (const [header, labels] of Object.entries(value.choices ?? {})) {
    requireString(header, 'question', MAX_FIELD_CHARS)
    if (!Array.isArray(labels) || labels.length > 50) throw new TypeError('choices are a list of labels')
    choices[header] = labels.map((label) => requireString(label, 'choice', MAX_FIELD_CHARS))
  }
  const custom = {}
  for (const [header, text] of Object.entries(value.custom ?? {})) {
    requireString(header, 'question', MAX_FIELD_CHARS)
    custom[header] = requireString(text, 'typed answer', MAX_ANSWER_CHARS)
  }
  return { choices, custom, decline: value.decline === true }
}

/** An agent name (a plain word, see engine/choices.js). */
function requireAgent(value) {
  if (typeof value !== 'string' || !AGENT_NAME.test(value)) throw new TypeError('agent must be a plain agent name')
  return value
}

/**
 * What may come with a message: { pictures: [bytes], drops: [full paths] }.
 * Main checks each picture (picture-store.js) and each dropped path (files/dropped.js) properly.
 */
function messageExtras(raw, droppedPaths) {
  if (raw === undefined) return { pictures: [], drops: [] }
  if (raw === null || typeof raw !== 'object') throw new TypeError('message extras must be an object')
  const pictures = raw.pictures ?? []
  if (!Array.isArray(pictures) || pictures.length > MAX_PICTURES) throw new TypeError(`at most ${MAX_PICTURES} pictures`)
  for (const bytes of pictures) {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength > MAX_PICTURE_BYTES) throw new TypeError('a picture must be bytes, not too many')
  }
  const drops = raw.drops ?? []
  if (!Array.isArray(drops) || drops.length > MAX_DROPS) throw new TypeError(`at most ${MAX_DROPS} dropped items`)
  for (const given of drops) {
    requireString(given, 'dropped path', MAX_DROP_PATH_CHARS)
    if (!droppedPaths.has(given)) throw new TypeError('only items really dropped onto the window can be sent')
  }
  return { pictures, drops }
}

/** How a file is saved, as the editor opened it: { eol, bom, version } (version null: save anyway). */
function saveFormat(raw) {
  if (raw === null || typeof raw !== 'object') throw new TypeError('save details must be an object')
  if (raw.eol !== '\r\n' && raw.eol !== '\n') throw new TypeError('line endings are CRLF or LF')
  if (typeof raw.bom !== 'boolean') throw new TypeError('a file has a byte-order mark or not')
  if (raw.version !== null && !(typeof raw.version === 'string' && FILE_VERSION.test(raw.version))) throw new TypeError('unknown file version')
  return { eol: raw.eol, bom: raw.bom, version: raw.version }
}

function requireOffset(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_LIST_OFFSET) throw new TypeError('offset must be a small whole number')
  return value
}

/**
 * Wire the renderer to the puppy and the project shelf. Every handler checks
 * the message really came from OUR window and validates its arguments: the
 * renderer is treated as untrusted input, like a web page.
 * Returns a function that unregisters everything.
 */
export function registerIpc({ window, puppy, projects, trust, picker, conversations, clipboard, files, editor, placement, setTheme, confirmDeleteChat, confirmGit, about, profile, providers, authFlow, guided, documents, onProfileSaved = () => {} }) {
  const sendEvent = (type, payload) => {
    if (!window.isDestroyed()) window.webContents.send(Channels.EVENT, { type, payload })
  }
  const forwardAll = (emitter, types) =>
    Object.values(types).map((type) => {
      const forward = (payload) => sendEvent(type, payload)
      emitter.on(type, forward)
      return () => emitter.off(type, forward)
    })
  /**
   * A turn's handler, then a TURN_SETTLED marker down the event channel. Events
   * stay in order but an invoke's reply can overtake them, so the window waits
   * for this marker before closing the puppy's bubble: by then every word has arrived.
   */
  const settlesTurn =
    (handler) =>
    async (...args) => {
      try {
        return await handler(...args)
      } finally {
        sendEvent(TURN_SETTLED, null)
      }
    }
  const forwarders = [...forwardAll(puppy, PuppyEvents), ...forwardAll(conversations, ConversationEvents), ...forwardAll(providers, ProviderEvents)]
  const droppedPaths = new DroppedPaths()

  const handle = (channel, handler) =>
    ipcMain.handle(channel, (event, ...args) => {
      if (event.sender !== window.webContents) throw new Error('Rejected IPC from unknown sender')
      return handler(...args)
    })

  let windowUp = false
  handle(Channels.GET_STATE, () => {
    // Diagnostics: the page loaded and its code is running (the first thing it asks).
    if (!windowUp) console.log('[workshop] window is up')
    windowUp = true
    return puppy.state
  })

  // ---------- about and updates (main/engine/updates.js; Windows asks before installing) ----------
  const UPDATE_TROUBLE = 'Something went wrong with the update. Code Puppy was left as it was, or restarted.'
  handle(Channels.ABOUT, () => result(() => about.describe(), ''))
  handle(Channels.CHECK_UPDATES, () => result(async () => ({ check: await about.updates.check() }), UPDATE_TROUBLE))
  handle(Channels.INSTALL_UPDATE, (version, confirmedUnverified) => {
    requireString(version, 'version', 50)
    return result(async () => {
      if (!(await about.confirmInstall(version, confirmedUnverified === true))) return { done: false }
      return { done: true, ...(await about.updates.install(version, { confirmedUnverified: confirmedUnverified === true })) }
    }, UPDATE_TROUBLE)
  })
  handle(Channels.ROLLBACK_UPDATE, () =>
    result(async () => {
      const previous = about.updates.previous
      if (!previous || !(await about.confirmInstall(previous, true, true))) return { done: false }
      return { done: true, ...(await about.updates.rollback()) }
    }, UPDATE_TROUBLE),
  )
  handle(Channels.OPEN_ENGINE_PAGE, () => result(() => ({ opened: about.openEnginePage() }), ''))

  // Light or dark (main/appearance.js checks it is one of the two).
  handle(Channels.SET_THEME, (theme) => {
    setTheme(theme)
    return { ok: true }
  })

  // ---------- projects ----------
  handle(Channels.LIST_PROJECTS, () => projects.list())
  handle(Channels.PICK_FOLDER, (purpose) => {
    if (!FolderPicker.isPurpose(purpose)) throw new TypeError('unknown folder purpose')
    return picker.pick(purpose)
  })
  // A new project may be made inside the default projects folder (a folder she chose) without choosing it again.
  const isDefaultFolder = (folder) => sameFolder(folder, profile.get().projectsFolder)
  handle(Channels.PLAN_PROJECT, (raw) =>
    result(() => ({ folder: projects.planNew(projectInput(raw, 'parent', picker, isDefaultFolder)).folder }), PROJECT_TROUBLE),
  )
  handle(Channels.CREATE_PROJECT, (raw) =>
    result(async () => {
      const project = projects.createNew(projectInput(raw, 'parent', picker, isDefaultFolder))
      await trust.trustCreated(project) // she just made this folder
      return { project }
    }, PROJECT_TROUBLE),
  )
  handle(Channels.ADD_PROJECT, (raw) =>
    result(() => ({ project: projects.addExisting(projectInput(raw, 'folder', picker)) }), PROJECT_TROUBLE),
  )

  // Code Puppy's own trust for a project's folder. Asked about only when still undecided; her answer is remembered by Code Puppy.
  handle(Channels.TRUST_STATUS, (projectId) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    return trust.status(projectId)
  })
  handle(Channels.TRUST_DECIDE, (projectId, yes) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    if (typeof yes !== 'boolean') throw new TypeError('yes is true or false')
    return result(() => trust.decide(projectId, yes), TRUST_TROUBLE)
  })

  // ---------- project settings (the gear) ----------
  // A project's chat screen opened: new chats start in its folder.
  handle(Channels.ENTER_PROJECT, (projectId) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    return result(async () => {
      await placement.prepare(projectId)
      return {}
    }, PLACE_TROUBLE)
  })

  // ---------- saved chats ----------
  handle(Channels.LIST_CONVERSATIONS, (projectId, archived = false) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    return result(() => ({ conversations: conversations.list(projectId, { archived: archived === true }) }), CHAT_TROUBLE)
  })
  handle(Channels.SEARCH_CONVERSATIONS, (projectId, query) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    requireString(query, 'search', MAX_FIELD_CHARS)
    return result(async () => ({ conversations: await conversations.search(projectId, query) }), CHAT_TROUBLE)
  })
  handle(Channels.RENAME_CONVERSATION, (projectId, conversationId, title) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    requireString(conversationId, 'chat id', MAX_ID_CHARS)
    requireString(title, 'name', MAX_FIELD_CHARS)
    return result(() => conversations.rename(projectId, conversationId, title), CHAT_TROUBLE)
  })
  handle(Channels.ARCHIVE_CONVERSATION, (projectId, conversationId, archived) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    requireString(conversationId, 'chat id', MAX_ID_CHARS)
    if (typeof archived !== 'boolean') throw new TypeError('archived is true or false')
    return result(() => conversations.archive(projectId, conversationId, archived), CHAT_TROUBLE)
  })
  // Windows asks first (main shows the box); only a yes deletes, in Code Puppy too.
  handle(Channels.DELETE_CONVERSATION, (projectId, conversationId) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    requireString(conversationId, 'chat id', MAX_ID_CHARS)
    return result(async () => {
      const chat = conversations.list(projectId, { archived: true }).find((entry) => entry.id === conversationId)
      if (!chat || !(await confirmDeleteChat(chat))) return { removed: false }
      return conversations.remove(projectId, conversationId)
    }, CHAT_TROUBLE)
  })
  // ---------- the Workshop's profile, and the first-launch welcome ----------
  handle(Channels.GET_WORKLOAD, () => result(() => ({ workload: puppy.workload() }), ''))
  handle(Channels.GET_PROFILE, () => result(() => ({ profile: profile.get(), suggestedProjectsFolder: suggestedProjectsFolder({ documents, workshopName: profile.get().workshopName }) }), ''))
  registerProviderIpc({ handle, result, requireString, providers, flow: authFlow, guided, profile, picker, documents, onProfileSaved })
  /**
   * Save the Workshop's own fields; with `toCodePuppy`, also give the names to
   * Code Puppy itself (its personality setting), so the puppy uses them too.
   */
  handle(Channels.SAVE_PROFILE, (changes, toCodePuppy = false) => {
    if (!changes || typeof changes !== 'object') throw new TypeError('profile changes are an object')
    const allowed = {}
    for (const key of ['workshopName', 'puppyName', 'ownerName', 'accent']) {
      if (changes[key] !== undefined) allowed[key] = requireString(changes[key], key, 80)
    }
    if (changes.firstLaunchDone === true) allowed.firstLaunchDone = true
    return result(async () => {
      const saved = profile.update(allowed)
      onProfileSaved()
      let codePuppy = ''
      if (toCodePuppy === true) {
        try {
          await puppy.setPersonality({ puppyName: saved.puppyName, ownerName: saved.ownerName })
          codePuppy = 'saved'
        } catch (error) {
          codePuppy = `Code Puppy couldn\u2019t take the names just now (${error?.message ?? error}); you can set them later with /personality.`
        }
      }
      return { profile: saved, codePuppy, suggestedProjectsFolder: suggestedProjectsFolder({ documents, workshopName: saved.workshopName }) }
    }, '')
  })

  // ---------- Code Puppy's own switches and actions ----------
  handle(Channels.SET_PERMISSIONS, (conversationId, mode) => {
    if (conversationId !== null) requireString(conversationId, 'chat id', MAX_ID_CHARS)
    requireString(mode, 'permission mode', 20)
    return result(async () => ({ said: await puppy.setPermissions(conversationId, mode) }), CHAT_TROUBLE)
  })
  handle(Channels.PLAN_MODE, (projectId, conversationId, on) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    requireString(conversationId, 'chat id', MAX_ID_CHARS)
    if (on !== undefined && on !== null && typeof on !== 'boolean') throw new TypeError('plan mode is on or off')
    return result(async () => ({ on: await conversations.planMode(projectId, conversationId, on ?? undefined) }), CHAT_TROUBLE)
  })
  handle(Channels.STEER, (text) => {
    const words = requireString(text, 'message', MAX_MESSAGE_CHARS).replace(/\r\n?/g, '\n')
    if (!words.trim()) return { ok: false, error: 'Message is empty.' }
    return result(async () => ({ steered: await puppy.steer(words) }), CHAT_TROUBLE)
  })
  handle(Channels.FORK_CONVERSATION, (projectId, conversationId) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    requireString(conversationId, 'chat id', MAX_ID_CHARS)
    return result(() => conversations.fork(projectId, conversationId), CHAT_TROUBLE)
  })

  // ---------- what a chat changed, and its repository ----------
  const CHANGE_SCOPES = new Set(['turn', 'session', 'uncommitted', 'branch'])
  const chatOf = (projectId, conversationId) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    requireString(conversationId, 'chat id', MAX_ID_CHARS)
  }
  const fileList = (files) => {
    if (files === null || files === undefined) return null
    if (!Array.isArray(files) || files.length > 2000) throw new TypeError('files are a list of paths')
    return files.map((file) => requireString(file, 'file', MAX_RELATIVE_PATH_CHARS))
  }
  handle(Channels.GET_CHANGES, (projectId, conversationId, scope) => {
    chatOf(projectId, conversationId)
    if (!CHANGE_SCOPES.has(scope)) throw new TypeError('unknown scope')
    return result(async () => ({ changes: await conversations.changes(projectId, conversationId, scope) }), CHAT_TROUBLE)
  })
  handle(Channels.GIT_STATUS, (projectId, conversationId) => {
    chatOf(projectId, conversationId)
    return result(async () => ({ git: await conversations.gitStatus(projectId, conversationId) }), CHAT_TROUBLE)
  })
  handle(Channels.GIT_DRAFT, (projectId, conversationId, files) => {
    chatOf(projectId, conversationId)
    return result(async () => conversations.draftCommit(projectId, conversationId, fileList(files)), CHAT_TROUBLE)
  })
  // Windows asks first, naming the files and the message.
  handle(Channels.GIT_COMMIT, (projectId, conversationId, message, files) => {
    chatOf(projectId, conversationId)
    requireString(message, 'commit message', 100_000)
    const chosen = fileList(files)
    return result(async () => {
      if (!message.trim()) return { done: false, problem: 'Write a commit message first.' }
      if (!(await confirmGit('commit', { message, files: chosen }))) return { done: false }
      return { done: true, ...(await conversations.commit(projectId, conversationId, message, chosen)) }
    }, CHAT_TROUBLE)
  })
  handle(Channels.GIT_PUSH, (projectId, conversationId, defaultBranch) => {
    chatOf(projectId, conversationId)
    return result(async () => {
      if (!(await confirmGit('push', { defaultBranch: defaultBranch === true }))) return { done: false }
      return { done: true, ...(await conversations.push(projectId, conversationId, defaultBranch === true)) }
    }, CHAT_TROUBLE)
  })
  handle(Channels.CONTINUE_LEGACY, (projectId, conversationId) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    requireString(conversationId, 'chat id', MAX_ID_CHARS)
    return result(() => conversations.continueLegacy(projectId, conversationId), CHAT_TROUBLE)
  })
  handle(Channels.OPEN_CONVERSATION, (projectId, conversationId) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    requireString(conversationId, 'chat id', MAX_ID_CHARS)
    return result(() => conversations.open(projectId, conversationId), CHAT_TROUBLE)
  })
  handle(Channels.GET_MODELS, () => result(async () => ({ choices: await conversations.models() }), MODELS_TROUBLE))
  // Code Puppy's model (a global setting in Code Puppy): typed into the chat shown, or the default session for a new chat.
  handle(Channels.SET_CHAT_MODEL, (projectId, conversationId, model) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    if (conversationId !== null) requireString(conversationId, 'chat id', MAX_ID_CHARS)
    return result(() => conversations.setModel(projectId, conversationId, requireModel(model)), CHAT_TROUBLE)
  })
  handle(Channels.COMPLETE, (conversationId, text) => {
    if (conversationId !== null) requireString(conversationId, 'chat id', MAX_ID_CHARS)
    requireString(text, 'text', 2000)
    return result(async () => ({ completions: await conversations.complete(conversationId, text) }), '')
  })
  // Only the preload sends this, with paths of files really dropped onto the window.
  handle(Channels.NOTE_DROPS, (paths) => {
    if (!Array.isArray(paths) || paths.length > MAX_DROPS) throw new TypeError(`at most ${MAX_DROPS} dropped items`)
    droppedPaths.note(paths.map((given) => requireString(given, 'dropped path', MAX_DROP_PATH_CHARS)))
    return true
  })
  handle(Channels.GET_AGENTS, () => result(async () => ({ choices: await conversations.agents() }), AGENTS_TROUBLE))
  handle(Channels.SET_CHAT_AGENT, (projectId, conversationId, agent) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    if (conversationId !== null) requireString(conversationId, 'chat id', MAX_ID_CHARS)
    return result(() => conversations.setAgent(projectId, conversationId, requireAgent(agent)), CHAT_TROUBLE)
  })

  // ---------- the Files tab (local only; nothing goes to Code Puppy) ----------
  handle(Channels.LIST_PROJECT_FOLDER, (projectId, folder, offset) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    requireString(folder, 'folder', MAX_RELATIVE_PATH_CHARS)
    requireOffset(offset)
    return result(async () => ({ listing: await files.list(projectId, folder, offset) }), FILES_TROUBLE)
  })

  // ---------- the Workshop's editor (its own path; nothing goes to Code Puppy) ----------
  const requirePath = (value, name) => requireString(value, name, MAX_RELATIVE_PATH_CHARS)
  const editing = (projectId, action) => {
    requireString(projectId, 'project id', MAX_ID_CHARS)
    return result(action, EDITOR_TROUBLE)
  }
  handle(Channels.EDITOR_OPEN, (projectId, file) => {
    requirePath(file, 'file')
    return editing(projectId, async () => ({ file: await editor.open(projectId, file) }))
  })
  handle(Channels.EDITOR_CHECK, (projectId, file, version) => {
    requirePath(file, 'file')
    if (!FILE_VERSION.test(String(version))) throw new TypeError('unknown file version')
    return editing(projectId, () => editor.check(projectId, file, version))
  })
  handle(Channels.EDITOR_SAVE, (projectId, file, text, format) => {
    requirePath(file, 'file')
    requireString(text, 'text', MAX_EDIT_BYTES)
    const checked = saveFormat(format)
    return editing(projectId, () => editor.save(projectId, file, text, checked))
  })
  handle(Channels.EDITOR_CREATE, (projectId, item, kind) => {
    requirePath(item, 'name')
    if (kind !== 'file' && kind !== 'folder') throw new TypeError('a new file or a new folder')
    return editing(projectId, () => editor.create(projectId, item, kind))
  })
  handle(Channels.EDITOR_MOVE, (projectId, from, to) => {
    requirePath(from, 'item')
    requirePath(to, 'new name')
    return editing(projectId, () => editor.move(projectId, from, to))
  })
  handle(Channels.EDITOR_DELETE, (projectId, item) => {
    requirePath(item, 'item')
    return editing(projectId, () => editor.remove(projectId, item))
  })

  // ---------- chat ----------
  handle(
    Channels.SEND_MESSAGE,
    settlesTurn(async (projectId, conversationId, text, extras) => {
      requireString(projectId, 'project id', MAX_ID_CHARS)
      if (conversationId !== null) requireString(conversationId, 'chat id', MAX_ID_CHARS)
      // Exactly as typed or pasted (only line endings made plain): no trimming of indented code or blank lines.
      const typed = requireString(text, 'message', MAX_MESSAGE_CHARS).replace(/\r\n?/g, '\n')
      const message = typed.trim() ? typed : ''
      const { pictures, drops } = messageExtras(extras, droppedPaths)
      if (!message && !pictures.length && !drops.length) return { ok: false, error: 'Message is empty.' }
      return result(() => conversations.send(projectId, conversationId, message, { pictures, drops }), null, 'error')
    }),
  )

  handle(Channels.STOP, () => puppy.stop())

  // An answer to Code Puppy's own question, passed back unchanged.
  handle(Channels.ANSWER_PERMISSION, (id, answer) => {
    requireString(id, 'question id', MAX_FIELD_CHARS)
    return puppy.answerPermission(id, requireAnswer(answer))
  })

  // Only ever WRITES plain text (what the user asked to copy); the page can't read the clipboard.
  handle(Channels.COPY_TEXT, (text) => {
    clipboard.writeText(requireString(text, 'text', MAX_COPY_CHARS))
    return true
  })

  handle(Channels.RECONNECT, () => {
    void puppy.restart()
    return true
  })

  return () => {
    forwarders.forEach((unsubscribe) => unsubscribe())
    Object.values(Channels).forEach((channel) => ipcMain.removeHandler(channel))
  }
}
