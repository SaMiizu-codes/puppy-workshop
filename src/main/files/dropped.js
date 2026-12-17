// A file or folder dropped onto the chat: only checked to be a real, local
// file or folder (so the message names something that exists). No
// Workshop-specific restrictions: Code Puppy's own tools, permissions and
// trust decide what happens with it, as in PowerShell.
import { realpath, stat } from 'node:fs/promises'
import path from 'node:path'

export const DropKind = Object.freeze({ FILE: 'file', FOLDER: 'folder' })

const nameOf = (given) => path.win32.basename(String(given ?? '')) || String(given ?? '')

const MAX_NOTED = 1000

/**
 * Paths that really were dropped onto the window. Only the preload reports
 * them, from real dropped files (a page script can't make a File with a
 * path), so a message can only carry what was really dropped in, like a
 * folder from the Windows picker (folder-picker.js wasChosen).
 */
export class DroppedPaths {
  #noted = new Set()

  note(paths) {
    for (const given of paths) {
      this.#noted.delete(given)
      this.#noted.add(given)
    }
    for (const oldest of [...this.#noted].slice(0, Math.max(0, this.#noted.size - MAX_NOTED))) this.#noted.delete(oldest)
  }

  has(given) {
    return this.#noted.has(given)
  }
}

/** { ok: true, path (real location), name, kind } or { ok: false, name, reason }. Never reads the contents. */
export async function checkDroppedPath(given) {
  const name = nameOf(given)
  if (typeof given !== 'string' || !path.isAbsolute(given)) return { ok: false, name, reason: 'Only files and folders with a full path can be dropped.' }
  try {
    const real = await realpath(given)
    const stats = await stat(real)
    if (!stats.isFile() && !stats.isDirectory()) return { ok: false, name, reason: 'Only files and folders can be dropped.' }
    return { ok: true, path: real, name, kind: stats.isDirectory() ? DropKind.FOLDER : DropKind.FILE }
  } catch (error) {
    return { ok: false, name, reason: `It couldn\u2019t be found (${error?.code ?? 'error'}).` }
  }
}
