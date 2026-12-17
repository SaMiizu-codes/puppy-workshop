// Puts the provider pieces together for the app: the secure entry window, the sign-in runner (Code Puppy's own
// dialogs), the guided console sign-in, and the service the window asks. Kept out of index.js so that stays small.
import { spawn } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import path from 'node:path'
import { installedCodePuppy } from '../engine/installed.js'
import { AuthFlow } from './auth-flow.js'
import { GuidedSignIn, launchConsole } from './guided-console.js'
import { SecretWindow } from './secret-window.js'
import { ProviderService } from './service.js'

/**
 * `electron`: { BrowserWindow, ipcMain, session, shell, clipboard }. `app`: what the main process knows: { window(),
 * engine, puppy, theme(), background(), here (the folder of the built main file), rendererUrl, engineEnv, testMode, dataDir }.
 * In a test copy the console is never opened: its command line is written to `guided-console.log` in the data folder.
 */
export function composeProviders(electron, app) {
  const { shell, clipboard } = electron
  const secretWindow = new SecretWindow(electron, {
    parent: app.window,
    theme: app.theme,
    background: app.background,
    preload: path.join(app.here, '../preload/index.cjs'),
    load: (window) => (app.rendererUrl ? window.loadURL(`${app.rendererUrl}/secret.html`) : window.loadFile(path.join(app.here, '../renderer/secret.html'))),
    clipboard,
    onSubmit: (id, value) => authFlow.secretAnswer(id, value),
    onCancel: (id) => authFlow.answer(id, null),
  })
  // Looked up on every call (not captured), so tests can stand in for the browser.
  const authFlow = new AuthFlow({ engine: app.engine, openLink: (url) => shell.openExternal(url), secret: secretWindow })
  const providers = new ProviderService({ engine: app.engine, puppy: app.puppy, flow: authFlow, guided: null })
  const guided = new GuidedSignIn({
    clipboard,
    isConnected: (kind) => providers.isConnected(kind),
    launch: () => {
      const exe = installedCodePuppy().command
      if (app.testMode) return appendFileSync(path.join(app.dataDir, 'guided-console.log'), `${JSON.stringify({ exe })}\n`)
      launchConsole({ exe, env: { ...process.env, ...app.engineEnv }, spawn })
    },
  })
  providers.attachGuided(guided)
  return { providers, authFlow, guided, secretWindow }
}
