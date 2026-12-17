// The ONLY bridge between the web page and the rest of the computer.
// Exposes a handful of specific functions; never ipcRenderer itself.
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { Channels } from '../shared/channels.js'
import { MAX_DROPS } from '../shared/drops.js'
import { SECRET_WINDOW, WINDOW_SWITCH } from '../shared/windows.js'
import { exposeSecretEntry } from './secret.js'
import { tagTheme } from './theme.js'

tagTheme()

/** A dropped File's full path ('' for one a page script made: those have none). */
function pathOf(file) {
  try {
    return webUtils.getPathForFile(file)
  } catch {
    return ''
  }
}

const workshopBridge = {
  getState: () => ipcRenderer.invoke(Channels.GET_STATE),
  listProjects: () => ipcRenderer.invoke(Channels.LIST_PROJECTS),
  pickFolder: (purpose) => ipcRenderer.invoke(Channels.PICK_FOLDER, purpose),
  planProject: (details) => ipcRenderer.invoke(Channels.PLAN_PROJECT, details),
  createProject: (details) => ipcRenderer.invoke(Channels.CREATE_PROJECT, details),
  addProject: (details) => ipcRenderer.invoke(Channels.ADD_PROJECT, details),
  trustStatus: (projectId) => ipcRenderer.invoke(Channels.TRUST_STATUS, projectId),
  trustDecide: (projectId, yes) => ipcRenderer.invoke(Channels.TRUST_DECIDE, projectId, yes),
  listConversations: (projectId, archived = false) => ipcRenderer.invoke(Channels.LIST_CONVERSATIONS, projectId, archived),
  searchConversations: (projectId, query) => ipcRenderer.invoke(Channels.SEARCH_CONVERSATIONS, projectId, query),
  renameConversation: (projectId, conversationId, title) => ipcRenderer.invoke(Channels.RENAME_CONVERSATION, projectId, conversationId, title),
  archiveConversation: (projectId, conversationId, archived) => ipcRenderer.invoke(Channels.ARCHIVE_CONVERSATION, projectId, conversationId, archived),
  // Windows asks first; { removed } says whether it went ahead.
  deleteConversation: (projectId, conversationId) => ipcRenderer.invoke(Channels.DELETE_CONVERSATION, projectId, conversationId),
  continueLegacy: (projectId, conversationId) => ipcRenderer.invoke(Channels.CONTINUE_LEGACY, projectId, conversationId),
  // Code Puppy's own switches and actions: permission mode (global), a chat's plan mode, steering the reply being written, forking a chat.
  setPermissions: (conversationId, mode) => ipcRenderer.invoke(Channels.SET_PERMISSIONS, conversationId, mode),
  planMode: (projectId, conversationId, on) => ipcRenderer.invoke(Channels.PLAN_MODE, projectId, conversationId, on),
  steer: (text) => ipcRenderer.invoke(Channels.STEER, text),
  forkConversation: (projectId, conversationId) => ipcRenderer.invoke(Channels.FORK_CONVERSATION, projectId, conversationId),
  // The Workshop's profile; with toCodePuppy, the names go to Code Puppy's own personality setting too.
  getWorkload: () => ipcRenderer.invoke(Channels.GET_WORKLOAD),
  getProfile: () => ipcRenderer.invoke(Channels.GET_PROFILE),
  saveProfile: (changes, toCodePuppy) => ipcRenderer.invoke(Channels.SAVE_PROFILE, changes, toCodePuppy),
  // About and updates (installing: Windows asks first; never automatic).
  about: () => ipcRenderer.invoke(Channels.ABOUT),
  checkUpdates: () => ipcRenderer.invoke(Channels.CHECK_UPDATES),
  installUpdate: (version, confirmedUnverified) => ipcRenderer.invoke(Channels.INSTALL_UPDATE, version, confirmedUnverified),
  rollbackUpdate: () => ipcRenderer.invoke(Channels.ROLLBACK_UPDATE),
  openEnginePage: () => ipcRenderer.invoke(Channels.OPEN_ENGINE_PAGE),
  // What a chat changed, and its repository (commit and push: Windows asks first).
  getChanges: (projectId, conversationId, scope) => ipcRenderer.invoke(Channels.GET_CHANGES, projectId, conversationId, scope),
  gitStatus: (projectId, conversationId) => ipcRenderer.invoke(Channels.GIT_STATUS, projectId, conversationId),
  gitDraft: (projectId, conversationId, files) => ipcRenderer.invoke(Channels.GIT_DRAFT, projectId, conversationId, files),
  gitCommit: (projectId, conversationId, message, files) => ipcRenderer.invoke(Channels.GIT_COMMIT, projectId, conversationId, message, files),
  gitPush: (projectId, conversationId, defaultBranch) => ipcRenderer.invoke(Channels.GIT_PUSH, projectId, conversationId, defaultBranch),
  openConversation: (projectId, conversationId) =>
    ipcRenderer.invoke(Channels.OPEN_CONVERSATION, projectId, conversationId),
  // conversationId null = start a new chat. extras: { pictures: [Uint8Array], drops: [paths from dropFiles] }
  // (main checks every picture and every dropped item).
  sendMessage: (projectId, conversationId, text, extras) =>
    ipcRenderer.invoke(Channels.SEND_MESSAGE, projectId, conversationId, text, extras),
  // Code Puppy's model (its own global setting): its list, and switching (conversationId null: no chat open).
  getModels: () => ipcRenderer.invoke(Channels.GET_MODELS),
  // AI providers. Code Puppy runs every sign-in and keeps every credential; these calls only start one, answer its
  // plain questions, cancel it, and read what is connected. A secret is typed in the secure window, never through here.
  getProviders: () => ipcRenderer.invoke(Channels.GET_PROVIDERS),
  connectProvider: (kind, details) => ipcRenderer.invoke(Channels.PROVIDER_CONNECT, kind, details),
  answerAuth: (dialogId, value) => ipcRenderer.invoke(Channels.AUTH_ANSWER, dialogId, value),
  cancelAuth: () => ipcRenderer.invoke(Channels.AUTH_CANCEL),
  dismissAuth: () => ipcRenderer.invoke(Channels.AUTH_DISMISS),
  reopenSignInLink: () => ipcRenderer.invoke(Channels.AUTH_REOPEN_LINK),
  startGuidedSignIn: (kind) => ipcRenderer.invoke(Channels.GUIDED_START, kind),
  cancelGuidedSignIn: () => ipcRenderer.invoke(Channels.GUIDED_CANCEL),
  setDefaultModel: (model) => ipcRenderer.invoke(Channels.SET_DEFAULT_MODEL, model),
  // The default projects folder: the suggested one or one from the folder picker (null clears it).
  setProjectsFolder: (folder) => ipcRenderer.invoke(Channels.SET_PROJECTS_FOLDER, folder),
  setChatModel: (projectId, conversationId, model) => ipcRenderer.invoke(Channels.SET_CHAT_MODEL, projectId, conversationId, model),
  // Code Puppy's agent (the "+" menu; its own global setting): its list, and switching.
  getAgents: () => ipcRenderer.invoke(Channels.GET_AGENTS),
  setChatAgent: (projectId, conversationId, agent) => ipcRenderer.invoke(Channels.SET_CHAT_AGENT, projectId, conversationId, agent),
  // Code Puppy's own completions for what's typed (conversationId null: a new chat).
  complete: (conversationId, text) => ipcRenderer.invoke(Channels.COMPLETE, conversationId, text),
  // Files and folders dropped onto the window (Files from the drop): their full paths, which main
  // then accepts in a message. Only real dropped files have one.
  dropFiles: async (files) => {
    const paths = [...files].map(pathOf).filter(Boolean).slice(0, MAX_DROPS)
    if (paths.length) await ipcRenderer.invoke(Channels.NOTE_DROPS, paths)
    return paths
  },
  stop: () => ipcRenderer.invoke(Channels.STOP),
  // An answer to one of Code Puppy's questions: an option label, null, or { choices, custom, decline }.
  answerPermission: (id, answer) => ipcRenderer.invoke(Channels.ANSWER_PERMISSION, id, answer),
  reconnect: () => ipcRenderer.invoke(Channels.RECONNECT),
  copyText: (text) => ipcRenderer.invoke(Channels.COPY_TEXT, text),
  // Folder browsing: project-relative paths only, every one checked by ProjectGate in main.
  listProjectFolder: (projectId, folder, offset) => ipcRenderer.invoke(Channels.LIST_PROJECT_FOLDER, projectId, folder, offset),
  // The Workshop's editor: project-relative paths only; main checks each one, and none of it reaches Code Puppy.
  editorOpen: (projectId, file) => ipcRenderer.invoke(Channels.EDITOR_OPEN, projectId, file),
  editorCheck: (projectId, file, version) => ipcRenderer.invoke(Channels.EDITOR_CHECK, projectId, file, version),
  editorSave: (projectId, file, text, format) => ipcRenderer.invoke(Channels.EDITOR_SAVE, projectId, file, text, format),
  editorCreate: (projectId, item, kind) => ipcRenderer.invoke(Channels.EDITOR_CREATE, projectId, item, kind),
  editorMove: (projectId, from, to) => ipcRenderer.invoke(Channels.EDITOR_MOVE, projectId, from, to),
  editorDelete: (projectId, item) => ipcRenderer.invoke(Channels.EDITOR_DELETE, projectId, item),
  // A project's chat screen opened: new chats start in its folder.
  enterProject: (projectId) => ipcRenderer.invoke(Channels.ENTER_PROJECT, projectId),
  // 'light' or 'dark': the page switches itself; main remembers it and colours the window.
  setTheme: (theme) => ipcRenderer.invoke(Channels.SET_THEME, theme),
  onEvent: (callback) => {
    const listener = (_event, message) => callback(message)
    ipcRenderer.on(Channels.EVENT, listener)
    return () => ipcRenderer.removeListener(Channels.EVENT, listener)
  },
}

// The secure entry window gets its own tiny bridge and nothing of the Workshop's.
if (process.argv.includes(`${WINDOW_SWITCH}${SECRET_WINDOW}`)) exposeSecretEntry()
else contextBridge.exposeInMainWorld('workshop', workshopBridge)

