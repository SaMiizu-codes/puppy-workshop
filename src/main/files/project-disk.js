// Changing files inside one project folder, safely. Main process only. Used
// by the puppy's file writes (coding/coding-files.js, after its own checks) and by
// the user's Files tab (project-files.js).
//
// Every path is project-relative ("src/App.jsx", checked by path-rules.js)
// and walked from the project's REAL folder one name at a time: each existing
// name must be listed under that exact name (not a short name like GIT~1 or
// another spelling) and must not be a link or junction, so nothing here ever
// reaches outside the project. Writes go to a new file next to the target,
// then are renamed over it, so a failed save never leaves half a file.
// Deleting moves things to the Recycle Bin (`trash`), never erases them.
//
// An application-level layer, not a Windows sandbox.
import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { checkRelativePath } from '../project-gate/path-rules.js'

export class DiskError extends Error {
  constructor(reason) {
    super(reason)
    this.name = 'DiskError'
  }
}

const refuse = (reason) => {
  throw new DiskError(reason)
}

/** The names in a checked project-relative path. */
function namesOf(relative) {
  const problem = checkRelativePath(relative)
  if (problem) refuse(problem.reason)
  return relative.split('/')
}

/** Why a file-system error happened, in plain words (only its code: Node's messages carry full paths). */
export function diskTrouble(error) {
  switch (error?.code) {
    case 'EEXIST':
      return 'Something with that name is already there.'
    case 'ENOENT':
      return 'It isn\u2019t there any more.'
    case 'EBUSY':
    case 'EPERM':
    case 'EACCES':
      return 'Windows didn\u2019t allow that (another program may be using it). Try again in a moment.'
    case 'ENOTEMPTY':
      return 'That folder isn\u2019t empty.'
    default:
      return `That didn\u2019t work (${typeof error?.code === 'string' ? error.code : 'unknown problem'}).`
  }
}

export class ProjectDisk {
  #root
  #trash

  /** `root`: the project folder; `trash(fullPath)` moves something to the Recycle Bin (Electron's shell.trashItem). */
  static async open(root, { trash = null } = {}) {
    return new ProjectDisk(await realpath(root), trash)
  }

  constructor(realRoot, trash) {
    this.#root = realRoot
    this.#trash = trash
  }

  /** Write `data` (text as UTF-8, or bytes) to a file, creating it and its folders if needed. */
  async write(relative, data) {
    const { folder, target, stats } = await this.#walk(namesOf(relative), { createFolders: true })
    if (stats && !stats.isFile()) refuse(`"${path.basename(target)}" is not a plain file.`)
    const temp = path.join(folder, `.workshop-write-${randomUUID()}.tmp`)
    await writeFile(temp, data, { flag: 'wx' })
    try {
      await rename(temp, target)
    } catch (error) {
      await rm(temp, { force: true })
      throw error
    }
  }

  /** A new, empty file; never replaces anything. */
  async createFile(relative) {
    const { target } = await this.#walk(namesOf(relative), { mustBeNew: true })
    await writeFile(target, '', { flag: 'wx' })
  }

  /** A new, empty folder; never replaces anything. */
  async createFolder(relative) {
    const { target } = await this.#walk(namesOf(relative), { mustBeNew: true })
    await mkdir(target)
  }

  /** Rename or move a file or folder within the project; never onto something that's already there. */
  async move(from, to) {
    const source = await this.#walk(namesOf(from), { mustExist: true })
    const toNames = namesOf(to)
    if (to.toLowerCase() === from.toLowerCase()) {
      // Only the capital letters change: Windows sees the same name, so it renames in place.
      return rename(source.target, path.join(source.folder, toNames.at(-1)))
    }
    if (to.toLowerCase().startsWith(`${from.toLowerCase()}/`)) refuse('A folder can\u2019t be moved inside itself.')
    const target = await this.#walk(toNames, { mustBeNew: true })
    await rename(source.target, target.target)
  }

  /** Move a file or folder to the Recycle Bin. */
  async moveToTrash(relative) {
    if (!this.#trash) refuse('The Recycle Bin isn\u2019t available.')
    const { target } = await this.#walk(namesOf(relative), { mustExist: true })
    await this.#trash(target)
  }

  /** { size, modified } of a file (to notice changes made elsewhere), or null if it's gone. */
  async stat(relative) {
    const { stats } = await this.#walk(namesOf(relative), {})
    return stats?.isFile() ? { size: stats.size, modified: stats.mtimeMs } : null
  }

  /** Walk to the last name: { folder, target, stats } (stats null if it doesn't exist). */
  async #walk(names, { createFolders = false, mustBeNew = false, mustExist = false }) {
    let folder = this.#root
    for (const name of names.slice(0, -1)) {
      const stats = await this.#entry(folder, name)
      if (!stats && !createFolders) refuse(`The folder "${name}" isn\u2019t there.`)
      if (!stats) await mkdir(path.join(folder, name))
      else if (!stats.isDirectory()) refuse(`"${name}" is not a folder.`)
      folder = path.join(folder, name)
    }
    const stats = await this.#entry(folder, names.at(-1))
    if (mustBeNew && stats) refuse(`Something called "${names.at(-1)}" is already there.`)
    if (mustExist && !stats) refuse(`"${names.at(-1)}" isn\u2019t there any more.`)
    return { folder, target: path.join(folder, names.at(-1)), stats }
  }

  /** One name in `folder`, checked (exact name, not a link), or null if there's nothing by that name. */
  async #entry(folder, name) {
    const stats = await lstat(path.join(folder, name)).catch((error) => (error?.code === 'ENOENT' ? null : refuse(diskTrouble(error))))
    if (!stats) return null
    if (!(await readdir(folder)).includes(name)) refuse(`"${name}" isn\u2019t the exact name on disk (a short name or a different spelling).`)
    if (stats.isSymbolicLink()) refuse(`"${name}" is a link (or junction), which the Workshop never goes through.`)
    if (!stats.isFile() && !stats.isDirectory()) refuse(`"${name}" is not a plain file or folder.`)
    return stats
  }
}
