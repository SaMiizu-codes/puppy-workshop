// Where a new chat starts: in its project's folder, or in the Workshop's own
// sandbox folder when the project's folder is gone. One engine serves every folder at once,
// so nothing restarts; this only tells the connection where the next new chat
// goes. It decides WHERE, never WHAT: permissions stay Code Puppy's own.
// (Replaces coding/placement.js, which moved a single-folder Code Puppy.)
export class FolderPlacement {
  #puppy
  #projects
  #sandboxDir

  constructor({ puppy, projects, sandboxDir }) {
    this.#puppy = puppy
    this.#projects = projects
    this.#sandboxDir = sandboxDir
  }

  async prepare(projectId) {
    const project = projectId ? this.#projects.get(projectId) : null
    if (project && project.found !== false) this.#puppy.useFolder(project.path, project.id)
    else this.#puppy.useFolder(this.#sandboxDir, null)
  }

  /** Nothing to leave: chats keep the folder they started in, as in Code Puppy. */
  async leave() {}
}
