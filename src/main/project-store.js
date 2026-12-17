import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, rmdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { MAX_PROJECT_NAME_CHARS, PROJECT_COLORS, PROJECT_ICONS } from '../shared/project-options.js'
import { FriendlyError } from './friendly-error.js'
import { readJsonFile, writeJsonFile } from './json-file.js'

const TAGLINE_CREATED = 'Fresh from the workshop'
const TAGLINE_ADDED = 'Moved into the workshop'
const COLOR_IDS = new Set(PROJECT_COLORS.map((color) => color.id))
const ICON_IDS = new Set(PROJECT_ICONS.map((icon) => icon.id))
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/
const BAD_FOLDER_CHARS = /[<>:"/\\|?*]/
const RESERVED_FOLDER_NAMES = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i

/** A problem with a project, worth telling the user about in plain friendly words. */
export class ProjectError extends FriendlyError {}

/** Two spellings of the same Windows folder get the same key. */
export function folderKey(folder) {
  return path.resolve(folder).replace(/[\\/]+$/, '').toLowerCase()
}

function isDirectory(folder) {
  try {
    return statSync(folder).isDirectory()
  } catch {
    return false
  }
}

function cleanName(name) {
  const trimmed = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : ''
  if (!trimmed) throw new ProjectError('Please give your project a name.')
  if (trimmed.length > MAX_PROJECT_NAME_CHARS) {
    throw new ProjectError(`Project names can be up to ${MAX_PROJECT_NAME_CHARS} characters long.`)
  }
  if (CONTROL_CHARS.test(trimmed)) throw new ProjectError('That name has hidden characters in it. Please retype it.')
  return trimmed
}

/** Windows' rules for folder names, explained kindly. */
function checkFolderName(name) {
  if (BAD_FOLDER_CHARS.test(name)) {
    throw new ProjectError('Folder names can’t use these characters: < > : " / \\ | ? *')
  }
  if (name.endsWith('.')) throw new ProjectError('Folder names can’t end with a dot.')
  if (RESERVED_FOLDER_NAMES.test(name)) throw new ProjectError('Windows keeps that name for itself. Please pick another one.')
}

function checkLook(color, icon) {
  if (!COLOR_IDS.has(color)) throw new ProjectError('Please pick a folder color.')
  if (!ICON_IDS.has(icon)) throw new ProjectError('Please pick an icon.')
}

function isValidEntry(project) {
  return (
    project !== null &&
    typeof project === 'object' &&
    ['id', 'name', 'path'].every((key) => typeof project[key] === 'string' && project[key]) &&
    COLOR_IDS.has(project.color) &&
    ICON_IDS.has(project.icon)
  )
}

/**
 * the user's project list, saved as JSON in the Workshop's OWN app-data
 * folder. It never writes inside a project: adding an existing project only
 * checks the folder exists, and creating one makes a single empty folder,
 * only if nothing is already there.
 */
export class ProjectStore {
  #file
  #projects

  constructor({ file, defaults = [], log = console }) {
    this.#file = file
    this.#projects = this.#load(defaults, log)
  }

  /** Every project, plus whether its folder can still be found. */
  list() {
    return this.#projects.map(withStatus)
  }

  has(id) {
    return this.#projects.some((project) => project.id === id)
  }

  /** One project (like list() gives it), or null. */
  get(id) {
    const project = this.#projects.find((entry) => entry.id === id)
    return project ? withStatus(project) : null
  }

  /** Check a new project WITHOUT creating anything; returns where its folder would go. */
  planNew({ name, parent, color, icon } = {}) {
    const projectName = cleanName(name)
    checkFolderName(projectName)
    checkLook(color, icon)
    if (typeof parent !== 'string' || !isDirectory(parent)) {
      throw new ProjectError('That spot couldn’t be found. Please choose it again.')
    }
    const folder = path.join(parent, projectName)
    if (existsSync(folder)) {
      throw new ProjectError(
        `There’s already a folder called “${projectName}” in that spot. Pick a different name so nothing gets overwritten.`,
      )
    }
    this.#checkNotOnShelf(projectName, folder)
    return { name: projectName, folder, color, icon }
  }

  /** Make one new, empty project folder and put it on the shelf. */
  createNew(input) {
    const plan = this.planNew(input)
    try {
      mkdirSync(plan.folder) // not recursive: fails rather than reuse an existing folder
    } catch (error) {
      throw new ProjectError(explainMkdirFailure(error, plan.name))
    }
    try {
      return this.#add({ ...plan, tagline: TAGLINE_CREATED })
    } catch (error) {
      rmdirSync(plan.folder) // only ever removes the empty folder we just made
      throw error
    }
  }

  /** Put a folder that already exists on the shelf. Its contents are never touched. */
  addExisting({ name, folder, color, icon } = {}) {
    const projectName = cleanName(name)
    checkLook(color, icon)
    if (typeof folder !== 'string' || !isDirectory(folder)) {
      throw new ProjectError('That folder couldn’t be found. Please choose it again.')
    }
    const resolved = path.resolve(folder)
    this.#checkNotOnShelf(projectName, resolved)
    return this.#add({ name: projectName, folder: resolved, color, icon, tagline: TAGLINE_ADDED })
  }

  #checkNotOnShelf(name, folder) {
    const key = folderKey(folder)
    const sameFolder = this.#projects.find((project) => folderKey(project.path) === key)
    if (sameFolder) throw new ProjectError(`That folder is already on your shelf as “${sameFolder.name}”.`)
    const sameName = this.#projects.find((project) => project.name.toLowerCase() === name.toLowerCase())
    if (sameName) throw new ProjectError(`You already have a project called “${sameName.name}”. Try a different name.`)
  }

  #add({ name, folder, color, icon, tagline }) {
    const project = { id: randomUUID(), name, tagline, path: folder, color, icon, addedAt: new Date().toISOString() }
    const next = [...this.#projects, project]
    this.#save(next)
    this.#projects = next
    return { ...project, found: true }
  }

  #load(defaults, log) {
    // Missing or unreadable (kept to one side by readJsonFile): start from the defaults.
    const saved = readJsonFile(this.#file, { isValid: (data) => Array.isArray(data?.projects), log })
    if (!saved) return this.#seed(defaults)
    return saved.projects.filter(isValidEntry)
  }

  #seed(defaults) {
    const projects = defaults.map((project) => ({ ...project }))
    this.#save(projects)
    return projects
  }

  #save(projects) {
    writeJsonFile(this.#file, { version: 1, projects })
  }
}

/** Settings of older Workshops: left in the file untouched (nothing is ever lost), but they mean nothing any more. */
const RETIRED_FIELDS = Object.freeze(['coding', 'trusted', 'projectMap', 'fileBrowsing', 'chatOnly', 'privateItems', 'fileSharing'])

/** A project as the window sees it: its own fields, and whether its folder can still be found. */
function withStatus(project) {
  const shown = { ...project }
  for (const field of RETIRED_FIELDS) delete shown[field]
  return { ...shown, found: isDirectory(project.path) }
}

function explainMkdirFailure(error, name) {
  switch (error?.code) {
    case 'EEXIST':
      return `There’s already a folder called “${name}” in that spot. Pick a different name so nothing gets overwritten.`
    case 'EPERM':
    case 'EACCES':
      return 'The Workshop isn’t allowed to make a folder there. Try a spot like your Documents folder.'
    case 'ENOENT':
      return 'That spot couldn’t be found. Please choose it again.'
    default:
      return `The Workshop couldn’t make the folder (${error?.code ?? error?.message ?? 'unknown problem'}).`
  }
}
