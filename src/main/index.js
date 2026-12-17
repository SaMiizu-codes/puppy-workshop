import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, session, shell } from 'electron'
import { mkdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ActivityNotebook } from './activity/activity-notebook.js'
import { Appearance, TITLE_BARS, WINDOW_COLOURS } from './appearance.js'
import { resolveAppPaths } from './app-paths.js'
import { ChatIndex } from './chat-index.js'
import { Engine } from './engine/engine.js'
import { EnginePuppy } from './engine/engine-puppy.js'
import { FolderPlacement } from './engine/folder-placement.js'
import { ProjectTrust } from './engine/project-trust.js'
import { engineProfile } from './engine/profile.js'
import { About, feedReader } from './engine/about.js'
import { findUv, installedCodePuppy } from './engine/installed.js'
import { CodePuppyUpdates, PYPI_FEED, uvRunner } from './engine/updates.js'
import { Conversations } from './conversations.js'
import { FolderPicker } from './folder-picker.js'
import { registerIpc } from './ipc.js'
import { composeProviders } from './providers/compose.js'
import { LegacyChats } from './legacy/legacy-chats.js'
import { guardNavigation } from './navigation-guard.js'
import { ProjectFiles } from './project-files.js'
import { ProjectEditor } from './files/project-editor.js'
import { ProjectStore } from './project-store.js'
import { ProfileStore } from './profile-store.js'
import { PictureStore } from './pictures/picture-store.js'
import { THEME_SWITCH } from '../shared/themes.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))

// Installed, development and test copies each get their own data folder
// (see app-paths.js); the puppy's sandbox (where he chats from, even when a project
// is open) lives inside it. Must happen before the app is ready, and before
// the one-window lock, which Electron keeps in that folder too.
const PATHS = refuseRemoteDebugging() ? null : choosePaths()

/**
 * The installed app can't be remote-controlled: its fuses already ignore
 * --inspect and NODE_OPTIONS, and Chromium's own debugging switches are
 * refused here (development and tests need them, so only when packaged).
 */
function refuseRemoteDebugging() {
  if (!app.isPackaged) return false
  const asked = ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk'].filter((name) =>
    app.commandLine.hasSwitch(name),
  )
  if (!asked.length) return false
  console.error(`[workshop] refusing to start with --${asked.join(', --')}`)
  app.exit(1)
  return true
}

/** %APPDATA%. Electron can't find it when the home folder is overridden (tests do), so fall back to the variable. */
function appDataFolder() {
  try {
    return app.getPath('appData')
  } catch (error) {
    if (process.env.APPDATA) return process.env.APPDATA
    throw error
  }
}

function choosePaths() {
  try {
    const paths = resolveAppPaths({
      isPackaged: app.isPackaged,
      env: process.env,
      appDataDir: appDataFolder(),
      tempDir: os.tmpdir(),
      version: app.getVersion(),
      appName: app.getName(),
    })
    app.setPath('userData', paths.dataDir)
    app.setAppUserModelId(paths.appUserModelId)
    return paths
  } catch (error) {
    // Never fall back to real data: stop instead.
    console.error(`[workshop] refusing to start: ${error.message}`)
    dialog.showErrorBox(`${app.getName()} can\u2019t start`, `${error.message}.\n\nNo data was opened or changed.`)
    app.exit(1)
    return null
  }
}

app.enableSandbox()

function createWindow(theme, title) {
  nativeTheme.themeSource = TITLE_BARS[theme]
  const window = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 760,
    minHeight: 560,
    show: false,
    title,
    backgroundColor: WINDOW_COLOURS[theme],
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(HERE, '../preload/index.cjs'),
      additionalArguments: [`${THEME_SWITCH}${theme}`], // the preload tags the page with it
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  })
  window.once('ready-to-show', () => window.show())
  // Keep the title saying which copy (and version) this is.
  window.on('page-title-updated', (event) => event.preventDefault())

  if (process.env.ELECTRON_RENDERER_URL) {
    window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    window.loadFile(path.join(HERE, '../renderer/index.html'))
  }
  return window
}

/**
 * No popups, no navigating away, no webviews, no camera/mic/etc prompts.
 * Web links from the puppy's replies open in the default browser instead.
 */
function lockDownWebContents() {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  app.on('web-contents-created', (_event, contents) => {
    // Looked up on every call (not captured), so tests can stand in for the browser.
    guardNavigation(contents, (url) => shell.openExternal(url))
  })
}

function boot() {
  lockDownWebContents()
  mkdirSync(PATHS.sandboxDir, { recursive: true })

  // The project list, the saved-chat index and the puppy's activity notebook live in
  // the Workshop's own app-data folder, never in a project. (Code Puppy saves
  // the chats themselves, thinking notes included.)
  const dataDir = app.getPath('userData')
  // FIRST, before anything writes into the data folder: whether this is an install from before profiles is judged from what's already there.
  const workshopProfile = new ProfileStore({ dataDir })
  const projects = new ProjectStore({ file: path.join(dataDir, 'projects.json') })
  // Code Puppy 1.0's own web engine (engine/): one process for every chat and
  // folder, local-only and authenticated. The installed Workshop uses the
  // user's own Code Puppy profile (conversations shared with PowerShell); a
  // development or test copy gets a separate profile in its own data folder,
  // so working on the Workshop never touches the real one (engine/profile.js).
  const profile = engineProfile({ mode: PATHS.mode, dataDir, fixturesDir: PATHS.mode === 'test' && !app.isPackaged ? path.join(app.getAppPath(), 'test', 'fixtures', 'engine') : null })
  if (!profile.native) console.log('[workshop] engine profile: separate (development/test copy)')
  const engine = new Engine({ cwd: PATHS.sandboxDir, stateDir: path.join(dataDir, 'engine'), env: profile.env, args: profile.args })
  const puppy = new EnginePuppy({ engine, folder: PATHS.sandboxDir })
  const placement = new FolderPlacement({ puppy, projects, sandboxDir: PATHS.sandboxDir })
  const trust = new ProjectTrust({ engine, projects })
  const conversations = new Conversations({
    puppy,
    projects,
    placement,
    // The old Workshop's chats, read from where they are (never changed), and
    // the folder Code Puppy 1.0 imports such chats from (its cache's autosaves).
    legacy: new LegacyChats({ dataDir }),
    legacyAutosaves: path.join(profile.env.XDG_CACHE_HOME ? path.join(profile.env.XDG_CACHE_HOME, 'code_puppy') : path.join(app.getPath('home'), '.code_puppy'), 'autosaves'),
    folderOf: (projectId) => projects.get(projectId)?.path ?? null,
    index: new ChatIndex({ file: path.join(dataDir, 'conversations.json') }),
    notebook: new ActivityNotebook({ dir: path.join(dataDir, 'activity') }),
    pictures: new PictureStore({ dir: path.join(dataDir, 'pictures') }),
  })
  // Light or dark: remembered, and set before the window first paints.
  const appearance = new Appearance({ file: path.join(dataDir, 'appearance.json') })
  // Titled with the Workshop's own name (its profile), and kept so when that changes.
  const titleOf = () => `${workshopProfile.get().workshopName}${PATHS.titleSuffix}`
  const window = createWindow(appearance.theme, titleOf())
  const setTheme = (theme) => {
    appearance.setTheme(theme)
    nativeTheme.themeSource = TITLE_BARS[theme]
    window.setBackgroundColor(WINDOW_COLOURS[theme])
  }
  // A test copy's "Documents" is a folder it was given, never the real one.
  const documents = PATHS.mode === 'test' && process.env.WORKSHOP_TEST_DOCUMENTS ? process.env.WORKSHOP_TEST_DOCUMENTS : app.getPath('documents')
  const picker = new FolderPicker({
    window,
    // Looked up on every call (not captured), so tests can stand in for the Windows picker.
    showOpenDialog: (...args) => dialog.showOpenDialog(...args),
    // New projects start where the default projects folder is, once she has chosen one.
    defaultPath: () => workshopProfile.get().projectsFolder ?? documents,
  })
  const { providers, authFlow, guided } = composeProviders(
    { BrowserWindow, ipcMain, session, shell, clipboard },
    { window: () => window, engine, puppy, theme: () => appearance.theme, background: () => WINDOW_COLOURS[appearance.theme], here: HERE, rendererUrl: process.env.ELECTRON_RENDERER_URL, engineEnv: profile.env, testMode: PATHS.mode === 'test', dataDir },
  )
  // The Files tab and the Workshop's editor: their own path, never to Code Puppy. Deletes go to the Recycle Bin, after Windows asks.
  const files = new ProjectFiles({ projects })
  const editor = new ProjectEditor({
    projects,
    trash: (fullPath) => shell.trashItem(fullPath),
    confirmDelete: (project, relative) => confirmDelete(window, project, relative),
  })
  // Unsaved work in the editor: the window says so, and Windows asks before it closes.
  window.webContents.on('will-prevent-unload', async () => {
    if (await confirmCloseUnsaved(window)) window.destroy()
  })
  // Diagnostics only: no chat text, no paths.
  let lastStatus = ''
  puppy.on('status', ({ status, block, codePuppyVersion }) => {
    const line = `[workshop] Code Puppy: ${status}${block ? ` (${block.kind})` : ''}${codePuppyVersion ? ` ${codePuppyVersion}` : ''}`
    if (line !== lastStatus) console.log(line)
    lastStatus = line
  })
  const about = new About({
    workshopVersion: app.getVersion(),
    engine,
    updates: new CodePuppyUpdates({
      engine,
      installed: () => installedCodePuppy(),
      runUv: updateRunner(PATHS.mode),
      readFeed: feedReader({ url: PYPI_FEED, testFeedFile: PATHS.mode === 'test' ? (process.env.WORKSHOP_TEST_UPDATES_FEED ?? null) : null }),
      stateDir: path.join(dataDir, 'engine'),
    }),
    ask: (options) => askWindows(window, options),
    openWindow: (url) => openEnginePage(url),
  })
  registerIpc({
    window, puppy, projects, trust, picker, conversations, clipboard, files, editor, placement, setTheme, about,
    profile: workshopProfile,
    providers, authFlow, guided, documents,
    onProfileSaved: () => window.setTitle(titleOf()),
    confirmDeleteChat: (chat) => confirmDeleteChat(window, chat),
    confirmGit: (action, details) => confirmGit(window, action, details),
  })
  void puppy.start()

  app.on('second-instance', () => {
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  app.on('before-quit', () => puppy.dispose())
}

/** Looked up on every call (not captured), so tests can stand in for the Windows dialog. */
async function askWindows(window, options) {
  const { response } = await dialog.showMessageBox(window, { type: 'question', defaultId: 1, cancelId: 1, noLink: true, ...options })
  return response === 0
}

function confirmDelete(window, project, relative) {
  return askWindows(window, {
    type: 'warning',
    title: 'Move to the Recycle Bin',
    message: `Move "${relative}" to the Recycle Bin?`,
    detail: `It is in ${project.name}. You can bring it back from the Recycle Bin.`,
    buttons: ['Move to Recycle Bin', 'Cancel'],
  })
}

/**
 * How Code Puppy is installed from here. The installed Workshop runs the
 * real uv. A test copy only ever runs a stand-in (WORKSHOP_TEST_UV, a script);
 * a development copy never installs unless WORKSHOP_DEV_ALLOW_UV_INSTALL=1: an
 * install is global, and working on the Workshop must not change the real one.
 */
function updateRunner(mode) {
  if (mode === 'installed' || (mode === 'dev' && process.env.WORKSHOP_DEV_ALLOW_UV_INSTALL === '1')) return uvRunner(findUv())
  if (mode === 'test' && process.env.WORKSHOP_TEST_UV) {
    const run = uvRunner(process.execPath, { ELECTRON_RUN_AS_NODE: '1' })
    return (args) => run([process.env.WORKSHOP_TEST_UV, ...args])
  }
  return async () => ({ code: -1, output: 'Installing Code Puppy is switched off in a development or test copy of the Workshop.' })
}

/** Code Puppy's own page, in a window of its own (its own session, kept on that page; links go to the browser). */
function openEnginePage(url) {
  const page = new BrowserWindow({
    width: 1200,
    height: 820,
    title: 'Code Puppy',
    autoHideMenuBar: true,
    webPreferences: { partition: 'code-puppy-page', contextIsolation: true, sandbox: true, nodeIntegration: false },
  })
  guardNavigation(page.webContents, (target) => shell.openExternal(target))
  void page.loadURL(url)
}

function confirmDeleteChat(window, chat) {
  return askWindows(window, {
    type: 'warning',
    title: 'Delete chat',
    message: `Delete "${chat.title}"?`,
    detail: 'It is deleted from Code Puppy too (PowerShell won\u2019t have it either), and can\u2019t be brought back. To keep it out of the way instead, archive it.',
    buttons: ['Delete chat', 'Cancel'],
  })
}

function confirmGit(window, action, { message = '', files = null, defaultBranch = false }) {
  if (action === 'commit') {
    const which = files?.length ? files.slice(0, 15).join('\n') + (files.length > 15 ? `\n\u2026and ${files.length - 15} more` : '') : 'every changed file'
    return askWindows(window, {
      title: 'Commit',
      message: 'Commit these changes?',
      detail: `${which}\n\nMessage:\n${message.slice(0, 600)}`,
      buttons: ['Commit', 'Cancel'],
    })
  }
  return askWindows(window, {
    type: 'warning',
    title: 'Push',
    message: defaultBranch ? 'Push to the default branch?' : 'Push this branch?',
    detail: 'The commits are sent to the remote repository (git push), where others may see them.',
    buttons: ['Push', 'Cancel'],
  })
}

function confirmCloseUnsaved(window) {
  return askWindows(window, {
    type: 'warning',
    title: 'Unsaved changes',
    message: 'Close the Workshop without saving?',
    detail: 'Some files in the editor have changes that are not saved yet. Closing now loses them.',
    buttons: ['Close without saving', 'Keep editing'],
  })
}

// Double-clicking the icon twice must not spawn two the puppy processes.
if (!PATHS) {
  // choosePaths already explained and is exiting.
} else if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.whenReady().then(boot)
  app.on('window-all-closed', () => app.quit())
}
