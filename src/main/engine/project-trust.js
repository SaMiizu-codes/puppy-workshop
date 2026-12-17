// Trust for the Workshop's projects, on Code Puppy's own `/trust` (trust.js).
//   · A project she CREATES here is trusted at once: she just made the folder.
//   · A folder that already existed is asked about once, when its project opens;
//     her answer (yes or no) is Code Puppy's own, so it is not asked again.
import { decideFolderTrust, folderTrust, TrustState } from './trust.js'

export class ProjectTrust {
  #engine
  #projects

  /** `engine`: an Engine (engine.js). `projects`: the ProjectStore. */
  constructor({ engine, projects }) {
    this.#engine = engine
    this.#projects = projects
  }

  #folderOf(projectId) {
    const project = projectId ? this.#projects.get(projectId) : null
    return project && project.found !== false ? project.path : null
  }

  /** { state }: a TrustState. UNKNOWN when the folder is gone or Code Puppy can't say yet, so nothing is asked on a guess. */
  async status(projectId) {
    const folder = this.#folderOf(projectId)
    if (!folder) return { state: TrustState.UNKNOWN }
    try {
      return { state: await folderTrust(this.#engine, folder) }
    } catch {
      return { state: TrustState.UNKNOWN }
    }
  }

  /** Her answer: trust the project's folder (`yes`) or keep it untrusted. Resolves to { state }. */
  async decide(projectId, yes) {
    const folder = this.#folderOf(projectId)
    if (!folder) throw new Error('That project\u2019s folder isn\u2019t there any more.')
    return { state: await decideFolderTrust(this.#engine, folder, yes === true) }
  }

  /** A project just created here. Never throws: the project exists either way, and the folder is asked about like any other if this failed. */
  async trustCreated(project) {
    try {
      await decideFolderTrust(this.#engine, project.path, true)
    } catch {
      // Not trusted yet: opening the project asks.
    }
  }
}
