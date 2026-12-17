// ProjectGate: the ONLY way the Workshop reads a project's files. Main
// process only. It can look at the disk and read; it cannot write, delete,
// rename or run anything (it is never given those functions, and a unit test
// checks its imports).
//
// Used by the Workshop's own file explorer and editor (never by Code Puppy):
//   listFolder()  names in one folder, for browsing
//   readBytes()   one file's bytes, for the editor (any text encoding)
//
// Reading one file ("src/App.jsx") goes:
//   1. names checked before any disk access (path-rules.js)
//   2. the path walked from the project's real folder, refusing links, and the
//      file's exact real name confirmed; its file ID noted
//   3. the file opened EXCLUSIVELY (Windows share mode 0): while ProjectGate
//      holds it, no other program can change, rename, replace or delete it
//   4. through that open handle: same file ID as checked, one name only (no
//      hard links), size limits; then read, and the handle's size and times
//      compared before and after
//   5. the path walked again: it must still lead to that same file
//
// Listing a folder (for browsing) walks to it the same way and reads only the
// NAMES in it (folder-entries.js): no file is opened.
//
// Limits (see README.md): an application-level safety layer, not a Windows
// security sandbox.
import { lstat, open, opendir, realpath } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { byFolderThenName, describeEntry } from './folder-entries.js'
import { checkName, checkRelativePath } from './path-rules.js'
import { Blocked, refusal, refusalForError } from './refusals.js'
import { protectedFolderIn } from './sensitive-names.js'

export const DEFAULT_LIMITS = Object.freeze({
  listPage: 200, // folder entries handed out at a time
  maxListed: 5000, // entries looked at in one folder, at most
})

// libuv's UV_FS_O_EXLOCK: on Windows, open with share mode 0 (see the probe in
// test/spike/project-gate-windows.probe.js). Read-only either way.
const O_RDONLY = 0
const UV_FS_O_EXLOCK = 0x10000000
export const READ_FLAGS = O_RDONLY | (process.platform === 'win32' ? UV_FS_O_EXLOCK : 0)

/** Waits before trying again when another program briefly has the file open. */
const BUSY_RETRY_MS = [50, 150, 400]
const READ_ONLY_FS = Object.freeze({ lstat, open, opendir, realpath })
const CONSTRUCT = Symbol('ProjectGate.open')
const BIG = { bigint: true }

export class ProjectGateError extends Error {
  constructor({ code, reason }) {
    super(reason)
    this.name = 'ProjectGateError'
    this.code = code
  }
}

const identityOf = (stats) => `${stats.dev}:${stats.ino}`
const sameVersion = (a, b) =>
  identityOf(a) === identityOf(b) && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs && a.nlink === b.nlink
const badProject = (reason) => new ProjectGateError(refusal(Blocked.BAD_PROJECT, reason))
/** The generic "file" wording, said about a folder. */
const FOLDER_WORDING = new Map([
  [Blocked.NOT_FOUND, 'That folder is not in the project any more.'],
  [Blocked.NO_ACCESS, 'Windows did not allow the Workshop to look in this folder.'],
  [Blocked.IN_USE, 'Another program is using this folder right now. Try again in a moment.'],
])
const folderRefusal = (refused) => (FOLDER_WORDING.has(refused.code) ? refusal(refused.code, FOLDER_WORDING.get(refused.code)) : refused)
const blockedResult = (relativePath, { code, reason }) =>
  Object.freeze({ ok: false, path: typeof relativePath === 'string' ? relativePath : null, code, reason })

/** The project folder's real location, refused if it isn't a plain local folder ProjectGate can guard. */
async function realProjectFolder(root, fs) {
  if (typeof root !== 'string' || /^[\\/]{2}/.test(root) || !/^[A-Za-z]:[\\/]/.test(root)) {
    throw badProject('The project must be a folder on a local drive, not a network or special Windows path.')
  }
  let real
  try {
    real = await fs.realpath(root)
  } catch (error) {
    throw new ProjectGateError(refusal(Blocked.BAD_PROJECT, `The project folder could not be opened: ${refusalForError(error).reason}`))
  }
  if (!/^[A-Za-z]:\\/.test(real)) throw badProject('The project folder really lives on a network or special drive, which ProjectGate does not support.')
  if (path.parse(real).root === real) throw badProject('A whole drive cannot be used as a project.')
  const home = await fs.realpath(os.homedir()).catch(() => os.homedir())
  if (real.toLowerCase() === home.toLowerCase()) throw badProject('Your whole user folder cannot be used as a project.')
  const inside = protectedFolderIn(real.split('\\').slice(1))
  if (inside) throw new ProjectGateError(refusal(Blocked.BAD_PROJECT, `The project folder is inside a protected folder. ${inside.reason}`))
  const stats = await fs.lstat(real, BIG)
  if (stats.isSymbolicLink() || !stats.isDirectory()) throw badProject('The project is not a plain folder.')
  if (stats.ino === 0n) throw badProject('This drive does not give files stable IDs, so ProjectGate cannot tell if a file is swapped.')
  return { real, identity: identityOf(stats) }
}

/** Read everything (up to `max` + 1 bytes, to notice growth) through the open handle. */
async function readAll(handle, size, max) {
  const buffer = Buffer.alloc(Math.min(size, max) + 1)
  let filled = 0
  while (filled < buffer.length) {
    const { bytesRead } = await handle.read(buffer, filled, buffer.length - filled, filled)
    if (bytesRead === 0) break
    filled += bytesRead
  }
  return buffer.subarray(0, filled)
}

export class ProjectGate {
  #fs
  #root
  #rootIdentity
  #limits

  /**
   * Guard one project. `root` is the project's folder; `label` (the project
   * name) starts every file ID, like "workshop-project://Bakery/src/App.jsx".
   * Throws ProjectGateError if the folder can't be guarded. `fs` is only for
   * tests (to simulate swaps); it gets the same four read-only functions.
   */
  static async open({ root, label, limits = {}, fs = READ_ONLY_FS }) {
    const labelProblem = typeof label === 'string' ? checkName(label) : refusal(Blocked.INVALID_PATH, 'No name.')
    if (labelProblem) throw badProject(`The project name cannot be used in file IDs. ${labelProblem.reason}`)
    const { real, identity } = await realProjectFolder(root, fs)
    return new ProjectGate(CONSTRUCT, { fs, root: real, identity, label, limits: { ...DEFAULT_LIMITS, ...limits } })
  }

  constructor(token, { fs, root, identity, label, limits }) {
    if (token !== CONSTRUCT) throw new TypeError('Use ProjectGate.open().')
    this.#fs = fs
    this.#root = root
    this.#rootIdentity = identity
    this.label = label
    this.#limits = Object.freeze(limits)
    Object.freeze(this)
  }

  get limits() {
    return this.#limits
  }

  /**
   * One folder's entries, names only ('' is the project folder itself), a page
   * at a time: { ok: true, path, entries, total, more, truncated } or
   * { ok: false, path, code, reason }. Entries are sorted folders first, and
   * any that can't be opened safely is marked `kept` (see folder-entries.js).
   */
  async listFolder(relativeFolder, { offset = 0 } = {}) {
    if (!Number.isSafeInteger(offset) || offset < 0) throw new TypeError('offset must be a whole number, 0 or more')
    const isRoot = relativeFolder === ''
    const names = isRoot ? [] : relativeFolder?.split?.('/')
    const nameProblem = isRoot ? null : checkRelativePath(relativeFolder)
    if (nameProblem) return blockedResult(relativeFolder, nameProblem)
    try {
      const before = await this.#locate(names, 'folder')
      if (before.refused) return blockedResult(relativeFolder, folderRefusal(before.refused))
      const { dirents, truncated } = await this.#readNames(path.join(this.#root, ...names))
      const after = await this.#locate(names, 'folder').catch(() => ({ refused: true }))
      if (after.refused || after.identity !== before.identity) {
        return blockedResult(relativeFolder, refusal(Blocked.CHANGED, 'The folder was moved or replaced while it was being looked at.'))
      }
      const all = dirents.map((dirent) => describeEntry(dirent, names)).sort(byFolderThenName)
      const end = offset + this.#limits.listPage
      return Object.freeze({
        ok: true,
        path: relativeFolder,
        entries: Object.freeze(all.slice(offset, end)),
        total: all.length,
        more: end < all.length,
        truncated,
      })
    } catch (error) {
      return blockedResult(relativeFolder, folderRefusal(refusalForError(error)))
    }
  }

  async #readNames(folder) {
    const dirents = []
    let truncated = false
    for await (const dirent of await this.#fs.opendir(folder, { bufferSize: 64 })) {
      if (dirents.length >= this.#limits.maxListed) {
        truncated = true
        break // leaving the loop closes the folder
      }
      dirents.push(dirent)
    }
    return { dirents, truncated }
  }

  /** One file's bytes, as they are (the editor works out the text): { ok: true, bytes } or a refusal. */
  readBytes(relativePath, maxBytes) {
    return this.#readChecked(relativePath, maxBytes)
  }

  /** Steps 1-5: { ok: true, bytes } or a refusal. */
  async #readChecked(relativePath, maxBytes) {
    const nameProblem = checkRelativePath(relativePath)
    if (nameProblem) return blockedResult(relativePath, nameProblem)
    const read = await this.#readLocked(relativePath.split('/'), maxBytes)
    return read.refused ? blockedResult(relativePath, read.refused) : { ok: true, bytes: read.bytes }
  }

  /** Steps 2-5: { bytes } read from the file that passed the checks, or { refused }. */
  async #readLocked(names, maxBytes) {
    let handle
    try {
      const before = await this.#locate(names, 'file')
      if (before.refused) return before
      handle = await this.#openExclusive(path.join(this.#root, ...names))
      const opened = await handle.stat(BIG)
      if (!opened.isFile()) return { refused: refusal(Blocked.NOT_A_FILE, 'That is not a regular file.') }
      if (identityOf(opened) !== before.identity) {
        return { refused: refusal(Blocked.CHANGED, 'The file was swapped for a different one while it was being checked. Nothing was read.') }
      }
      if (opened.nlink !== 1n) {
        return { refused: refusal(Blocked.HARD_LINK, 'This file has more than one name on disk (a hard link), so it may also live outside the project.') }
      }
      const size = Number(opened.size)
      if (size > maxBytes) {
        return { refused: refusal(Blocked.TOO_BIG, `The file is too big (the limit is ${Math.floor(maxBytes / 1024)} KB).`) }
      }
      const bytes = await readAll(handle, size, maxBytes)
      const afterRead = await handle.stat(BIG)
      if (bytes.length !== size || !sameVersion(opened, afterRead)) {
        return { refused: refusal(Blocked.CHANGED, 'The file changed while it was being read. Nothing was kept.') }
      }
      const after = await this.#locate(names, 'file').catch(() => ({ refused: true })) // e.g. a folder renamed meanwhile
      if (after.refused || after.identity !== before.identity) {
        return { refused: refusal(Blocked.CHANGED, 'The file was moved or replaced while it was being read. Nothing was kept.') }
      }
      return { bytes }
    } catch (error) {
      return { refused: refusalForError(error) }
    } finally {
      await handle?.close().catch(() => {})
    }
  }

  /**
   * Walk from the project's real folder to the file (or folder, if `want` is
   * 'folder'), one name at a time, refusing links; then confirm the path is
   * its exact real name. { identity }, or { refused }. No names = the project folder.
   */
  async #locate(names, want) {
    const rootNow = await this.#fs.lstat(this.#root, BIG)
    if (rootNow.isSymbolicLink() || !rootNow.isDirectory() || identityOf(rootNow) !== this.#rootIdentity) {
      return { refused: refusal(Blocked.PROJECT_CHANGED, 'The project folder was moved or replaced since it was opened.') }
    }
    let current = this.#root
    let stats = rootNow
    for (const [index, name] of names.entries()) {
      current = path.join(current, name)
      stats = await this.#fs.lstat(current, BIG)
      if (stats.isSymbolicLink()) {
        return { refused: refusal(Blocked.LINK, 'A link (symlink or junction) is on the way to this file. ProjectGate never follows links: they can lead outside the project.') }
      }
      const isLast = index === names.length - 1
      if (!isLast && !stats.isDirectory()) return { refused: refusalForError({ code: 'ENOTDIR' }) }
      if (isLast && want === 'file' && !stats.isFile()) {
        return { refused: refusal(Blocked.NOT_A_FILE, 'That is a folder (or something else), not a file.') }
      }
      if (isLast && want === 'folder' && !stats.isDirectory()) return { refused: refusal(Blocked.NOT_A_FOLDER, 'That is a file, not a folder.') }
    }
    if ((await this.#fs.realpath(current)) !== current) {
      return {
        refused: refusal(
          Blocked.NOT_REAL_NAME,
          'That is not the file\u2019s exact real name (different capital letters, a Windows short name like PROGRA~1, or a link). Use the name exactly as it appears in the project.',
        ),
      }
    }
    return { identity: identityOf(stats) }
  }

  async #openExclusive(file) {
    for (const wait of [...BUSY_RETRY_MS, null]) {
      try {
        return await this.#fs.open(file, READ_FLAGS)
      } catch (error) {
        if (error?.code !== 'EBUSY' || wait === null) throw error
        await delay(wait)
      }
    }
  }
}
