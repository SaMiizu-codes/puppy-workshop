// The Files tab's folder listings: every one goes through ProjectGate (no
// links, exact names), for every project. Nothing here talks to Code Puppy:
// what is browsed stays in the Workshop window.
import { FriendlyError } from './friendly-error.js'
import { checkName } from './project-gate/path-rules.js'
import { ProjectGate, ProjectGateError } from './project-gate/project-gate.js'
import { Blocked, WORTH_RETRYING } from './project-gate/refusals.js'

export class ProjectFilesError extends FriendlyError {}

export class ProjectFiles {
  #projects
  #openGate
  #gates = new Map() // project id -> Promise<ProjectGate>

  /** `openGate` is only for tests; normally ProjectGate.open. */
  constructor({ projects, openGate = (options) => ProjectGate.open(options) }) {
    this.#projects = projects
    this.#openGate = openGate
  }

  /** One page of a folder's entries (names only), as ProjectGate gives them. */
  async list(projectId, folder, offset = 0) {
    const gate = await this.#gate(projectId)
    const result = this.#noticeMoves(projectId, await gate.listFolder(folder, { offset }))
    return result.ok ? result : withRetry(result)
  }

  #project(projectId) {
    const project = this.#projects.get(projectId)
    if (!project) throw new ProjectFilesError('That project isn\u2019t on your shelf anymore.')
    return project
  }

  /** The project's gate, opened once and reused. */
  #gate(projectId) {
    const project = this.#project(projectId)
    if (!this.#gates.has(projectId)) {
      const opening = this.#openGate({ root: project.path, label: labelFor(project) }).catch((error) => {
        this.#gates.delete(projectId) // so "Look again" tries afresh
        if (error instanceof ProjectGateError) throw new ProjectFilesError(error.message)
        throw error
      })
      this.#gates.set(projectId, opening)
    }
    return this.#gates.get(projectId)
  }

  /** A project folder moved or replaced: open it afresh (all the folder checks again) next time. */
  #noticeMoves(projectId, result) {
    if (result.code === Blocked.PROJECT_CHANGED) this.#gates.delete(projectId)
    return result
  }
}

/** A refusal, plus whether trying again could help. */
const withRetry = (refused) => ({ ...refused, canRetry: WORTH_RETRYING.has(refused.code) })

/** The project's name for file IDs, or a plain stand-in if the name can't be used in one. */
const labelFor = (project) => (checkName(project.name) ? 'project' : project.name)
