// The secure entry window: where an API key (or any secret Code Puppy asks for) is typed.
//
// It is a small window of its own with its own bare page and its own preload, so the secret is never in
// the Workshop's main window: not in its page, its state, its drafts, its history or its logs. The value goes
// from this window to the main process and straight on to Code Puppy, which keeps it in its own credential
// store. Here it is only ever held in a variable until it is sent.
//
// Hardening: no developer tools, no navigation or popups, its own in-memory session (nothing persists),
// no spell-check service (typed text is not sent anywhere), and the window is hidden from screen capture.
// After a paste the clipboard is cleared if it still holds the secret. Windows' clipboard HISTORY (Win+V) is
// outside any app's control: a key copied from a password manager is best copied with a manager that marks it
// as sensitive, or typed.
import { Channels } from '../../shared/channels.js'
import { THEME_SWITCH } from '../../shared/themes.js'
import { SECRET_WINDOW, WINDOW_SWITCH } from '../../shared/windows.js'

export const SECRET_PARTITION = 'secret-entry'
const MAX_SECRET_CHARS = 20_000
const DEVTOOLS_KEYS = /^(F12|I)$/i

export class SecretWindow {
  #electron
  #options
  #window = null
  #pending = null // { id, title, label }

  /**
   * `electron`: { BrowserWindow, ipcMain, session }. `options`: { parent(), theme(), background(), preload,
   * load(window), clipboard, onSubmit(id, value), onCancel(id) }.
   */
  constructor(electron, options) {
    this.#electron = electron
    this.#options = options
    electron.ipcMain.handle(Channels.SECRET_DESCRIBE, (event) => (this.#own(event) ? { title: this.#pending?.title ?? '', label: this.#pending?.label ?? '' } : null))
    electron.ipcMain.handle(Channels.SECRET_SUBMIT, (event, value) => this.#own(event) && this.#submit(value))
    electron.ipcMain.handle(Channels.SECRET_CANCEL, (event) => this.#own(event) && this.#cancel())
  }

  get isOpen() {
    return this.#window !== null
  }

  open({ id, title, label }) {
    this.close(false)
    this.#pending = { id, title: String(title ?? '').slice(0, 200), label: String(label ?? '').slice(0, 100) }
    const { BrowserWindow, session } = this.#electron
    const { parent, theme, background, preload, load } = this.#options
    const window = new BrowserWindow({
      parent: parent(),
      modal: true,
      width: 500,
      height: 360,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      show: false,
      autoHideMenuBar: true,
      title: 'Secure entry',
      backgroundColor: background(),
      webPreferences: {
        preload,
        additionalArguments: [`${THEME_SWITCH}${theme()}`, `${WINDOW_SWITCH}${SECRET_WINDOW}`], // the preload then exposes the secure entry bridge only
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        spellcheck: false,
        devTools: false,
        partition: SECRET_PARTITION, // in memory only: nothing is kept
      },
    })
    this.#window = window
    window.removeMenu()
    window.setContentProtection(true)
    const secretSession = session.fromPartition(SECRET_PARTITION)
    secretSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (event) => event.preventDefault())
    window.webContents.on('before-input-event', (event, input) => {
      if (input.control && input.shift && DEVTOOLS_KEYS.test(input.key)) event.preventDefault()
      if (input.key === 'F12') event.preventDefault()
    })
    window.once('ready-to-show', () => window.show())
    window.on('closed', () => {
      if (this.#window !== window) return // closed by us (sent, cancelled, replaced): already dealt with
      const pending = this.#pending
      this.#window = null
      this.#pending = null
      if (pending) this.#options.onCancel(pending.id) // closed without sending: that is a cancel
    })
    load(window)
    return window
  }

  /** Close without answering (the sign-in ended some other way). `cancelled`: also tell Code Puppy "no". */
  close(cancelled = false) {
    const window = this.#window
    if (!window) return
    if (!cancelled) this.#pending = null // nothing left to cancel
    this.#window = null
    if (!window.isDestroyed()) window.destroy()
  }

  #own(event) {
    return this.#window !== null && !this.#window.isDestroyed() && event.sender === this.#window.webContents
  }

  #submit(value) {
    const pending = this.#pending
    if (!pending) return false
    if (typeof value !== 'string' || !value.trim() || value.length > MAX_SECRET_CHARS) return false
    this.#pending = null
    this.#clearClipboardIfHolds(value)
    const window = this.#window
    this.#window = null
    if (window && !window.isDestroyed()) window.destroy()
    this.#options.onSubmit(pending.id, value)
    return true
  }

  #cancel() {
    const pending = this.#pending
    this.close(false)
    if (pending) this.#options.onCancel(pending.id)
    return true
  }

  #clearClipboardIfHolds(value) {
    try {
      const { clipboard } = this.#options
      if (clipboard.readText() === value) clipboard.clear()
    } catch {
      // Nothing to clear.
    }
  }
}
