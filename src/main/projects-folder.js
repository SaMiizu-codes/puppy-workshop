// The default projects folder: where "start a brand-new project" makes its folder unless told otherwise.
// It is the user's own choice (the suggested one, or one picked in the Windows folder picker); the Workshop only
// ever creates the folder itself when it is the suggested one, and nothing inside it.
import { mkdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { folderKey } from './project-store.js'
import { FriendlyError } from './friendly-error.js'

/** A name that is safe as a folder name: no characters Windows refuses, no trailing dots or spaces. */
const folderSafe = (name) => String(name ?? '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/[. ]+$/g, '').trim()

/** `Documents\<Workshop name> Projects`. */
export function suggestedProjectsFolder({ documents, workshopName }) {
  return path.join(documents, `${folderSafe(workshopName) || 'Workshop'} Projects`)
}

export const sameFolder = (a, b) => typeof a === 'string' && typeof b === 'string' && folderKey(a) === folderKey(b)

/** Make sure `folder` exists (creating the suggested one when it is new) and is a real folder. Returns it. */
export function ensureProjectsFolder(folder, { make = (target) => mkdirSync(target, { recursive: true }), stat = statSync } = {}) {
  if (typeof folder !== 'string' || !path.isAbsolute(folder)) throw new FriendlyError('Pick a folder on this computer.')
  if (path.parse(folder).root === folder) throw new FriendlyError('Pick a folder inside a drive, not the whole drive.')
  try {
    make(folder)
    if (!stat(folder).isDirectory()) throw new Error('not a folder')
  } catch (error) {
    if (error instanceof FriendlyError) throw error
    throw new FriendlyError('The Workshop couldn’t use that folder. Pick another one, for example inside Documents.')
  }
  return folder
}
