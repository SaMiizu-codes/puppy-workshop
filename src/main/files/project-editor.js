// The Workshop's own editor, in the Files tab: open and save text files, and
// create, rename, move and delete files and folders in a project. Main process
// only, and on a path of its own: nothing here talks to Code Puppy (the
// boundaries test checks), so what is opened or typed here never reaches the puppy.
//
// Reads go through ProjectGate (exact names, never through links, nothing
// outside the project); changes through ProjectDisk (a new file, then renamed
// over the old one; deletes go to the Recycle Bin, after a Windows "are you
// sure?"). A save first checks the file is still the one that was opened.
//
// Nothing a file contains goes into an error message or a log.
import { createHash } from 'node:crypto'
import { FriendlyError } from '../friendly-error.js'
import { ProjectGate, ProjectGateError } from '../project-gate/project-gate.js'
import { Blocked } from '../project-gate/refusals.js'
import { DiskError, diskTrouble, ProjectDisk } from './project-disk.js'
import { bytesOf, MAX_EDIT_BYTES, textOf } from './text-format.js'

export class EditorError extends FriendlyError {}

const ONLY_TEXT = 'The editor opens UTF-8 text files only.'
/** Which version of a file this is: a fingerprint of its bytes. */
const versionOf = (bytes) => createHash('sha256').update(bytes).digest('hex')

export class ProjectEditor {
  #projects
  #trash
  #confirmDelete

  /** `trash(fullPath)` moves to the Recycle Bin; `confirmDelete(project, relative)` asks Windows (true to go ahead). */
  constructor({ projects, trash, confirmDelete }) {
    this.#projects = projects
    this.#trash = trash
    this.#confirmDelete = confirmDelete
  }

  /** A text file to edit: { path, text, eol, bom, mixed, version }. */
  async open(projectId, relative) {
    const read = await this.#read(projectId, relative)
    if (!read.ok) throw new EditorError(read.reason)
    const file = textOf(read.bytes)
    if (file.refused) throw new EditorError(file.refused.code === Blocked.BINARY ? file.refused.reason : ONLY_TEXT)
    return { path: relative, ...file, version: versionOf(read.bytes) }
  }

  /**
   * Has the file changed on disk since `version`? { state: 'same' | 'changed'
   * | 'gone' | 'unknown', version } (`version`: what is on disk now, if readable).
   */
  async check(projectId, relative, version) {
    const read = await this.#read(projectId, relative)
    if (read.ok) {
      const now = versionOf(read.bytes)
      return { state: now === version ? 'same' : 'changed', version: now }
    }
    if (read.code === Blocked.NOT_FOUND) return { state: 'gone' }
    return { state: read.code === Blocked.TOO_BIG ? 'changed' : 'unknown' }
  }

  /**
   * Save `text` with the file's own line endings and BOM. `version` is what
   * she opened (or last saved): if the file changed since, nothing is written
   * and { saved: false, conflict: 'changed' | 'gone' } comes back. A null
   * `version` saves anyway ("Keep mine"). { saved: true, version } otherwise.
   */
  async save(projectId, relative, text, { eol, bom, version }) {
    const bytes = bytesOf(text, { eol, bom })
    if (bytes.length > MAX_EDIT_BYTES) throw new EditorError(`That is more than the editor saves (${MAX_EDIT_BYTES / 1024 / 1024} MB). Nothing was saved.`)
    if (version !== null) {
      const { state } = await this.check(projectId, relative, version)
      if (state === 'unknown') throw new EditorError('The Workshop couldn\u2019t check the file just now (another program may be using it). Nothing was saved.')
      if (state !== 'same') return { saved: false, conflict: state }
    }
    await this.#change(projectId, (disk) => disk.write(relative, bytes))
    return { saved: true, version: versionOf(bytes) }
  }

  /** A new empty file or folder (`kind`: 'file' or 'folder'); never replaces anything. */
  async create(projectId, relative, kind) {
    await this.#change(projectId, (disk) => (kind === 'folder' ? disk.createFolder(relative) : disk.createFile(relative)))
    return {}
  }

  /** Rename or move a file or folder: { project }. */
  async move(projectId, from, to) {
    await this.#change(projectId, (disk) => disk.move(from, to))
    return { project: this.#project(projectId) }
  }

  /** Move a file or folder to the Recycle Bin, once Windows confirms: { removed, project }. */
  async remove(projectId, relative) {
    const project = this.#project(projectId)
    if (!(await this.#confirmDelete(project, relative))) return { removed: false, project }
    await this.#change(projectId, (disk) => disk.moveToTrash(relative))
    return { removed: true, project: this.#project(projectId) }
  }

  #project(projectId) {
    const project = this.#projects.get(projectId)
    if (!project) throw new EditorError('That project isn\u2019t on your shelf anymore.')
    return project
  }

  /** The file's bytes through a freshly opened gate (so a moved project folder is always noticed). */
  async #read(projectId, relative) {
    const project = this.#project(projectId)
    let gate
    try {
      gate = await ProjectGate.open({ root: project.path, label: 'project' })
    } catch (error) {
      if (error instanceof ProjectGateError) throw new EditorError(error.message)
      throw error
    }
    return gate.readBytes(relative, MAX_EDIT_BYTES)
  }

  /** Run `act(disk)` on the project's disk, with plain words for anything that goes wrong. */
  async #change(projectId, act) {
    const project = this.#project(projectId)
    try {
      return await act(await ProjectDisk.open(project.path, { trash: this.#trash }))
    } catch (error) {
      if (error instanceof DiskError) throw new EditorError(error.message)
      if (typeof error?.code === 'string') throw new EditorError(diskTrouble(error))
      throw error
    }
  }
}
