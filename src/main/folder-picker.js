import path from 'node:path'
import { folderKey } from './project-store.js'

const TITLES = Object.freeze({
  create: 'Where should the new project folder be created?',
  existing: 'Choose your project folder',
  'projects-root': 'Where should your new projects be kept?',
})

/**
 * Opens the Windows folder picker and remembers what the user really chose.
 * The web page can only ever *name* a folder that went through this picker,
 * so it can't point the puppy at a folder the user never picked.
 * `showOpenDialog` is Electron's dialog.showOpenDialog (injected for tests); `defaultPath` is a folder, or a
 * function of the purpose that gives one (the default projects folder, once chosen).
 */
export class FolderPicker {
  #chosen = new Set()
  #window
  #showOpenDialog
  #defaultPath

  constructor({ window, showOpenDialog, defaultPath }) {
    this.#window = window
    this.#showOpenDialog = showOpenDialog
    this.#defaultPath = defaultPath
  }

  static isPurpose(purpose) {
    return Object.hasOwn(TITLES, purpose)
  }

  /** Returns { folder, name } or null if the user cancelled. */
  async pick(purpose) {
    if (!FolderPicker.isPurpose(purpose)) throw new TypeError(`Unknown folder purpose: ${purpose}`)
    const { canceled, filePaths } = await this.#showOpenDialog(this.#window, {
      title: TITLES[purpose],
      defaultPath: typeof this.#defaultPath === 'function' ? this.#defaultPath(purpose) : this.#defaultPath,
      properties: ['openDirectory', 'dontAddToRecent'],
    })
    const folder = filePaths?.[0]
    if (canceled || !folder) return null
    this.#chosen.add(folderKey(folder))
    return { folder, name: path.basename(folder) }
  }

  wasChosen(folder) {
    return typeof folder === 'string' && this.#chosen.has(folderKey(folder))
  }
}
