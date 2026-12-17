// The Workshop's own presentation, kept in profile.json in its data folder:
// its name, the accent colour, the puppy's short name shown in the window,
// whether the first-launch welcome is done, and the default projects folder. The puppy's and owner's names
// that Code Puppy itself uses live in Code Puppy (its `personality` setting);
// the first-launch welcome sets them there.
//
// An install that already has data (projects, chats, appearance) is a
// Workshop from before profiles: it opens as the Workshop with nothing asked.
import { existsSync } from 'node:fs'
import path from 'node:path'
import { FLAVOUR } from './flavour.js'
import { readJsonFile, writeJsonFile } from './json-file.js'

export const ACCENTS = Object.freeze(['periwinkle', 'mint', 'rose', 'peach'])
const MAX_NAME = 40
const EARLIER_DATA = ['projects.json', 'conversations.json', 'appearance.json']

/** A new install, until the first-launch welcome is done. */
export const NEW_PROFILE = Object.freeze({ workshopName: 'Puppy Workshop', puppyName: 'Puppy', ownerName: '', accent: 'periwinkle', firstLaunchDone: false, projectsFolder: null })

const cleanName = (value, fallback) => {
  const text = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_NAME)
  return text || fallback
}

export class ProfileStore {
  #file
  #profile

  constructor({ dataDir }) {
    this.#file = path.join(dataDir, 'profile.json')
    const saved = readJsonFile(this.#file, { isValid: (data) => data && typeof data === 'object' })
    const earlier = !saved && FLAVOUR.existingInstallProfile !== null && EARLIER_DATA.some((name) => existsSync(path.join(dataDir, name)))
    this.#profile = this.#cleaned(saved ?? (earlier ? FLAVOUR.existingInstallProfile : NEW_PROFILE), saved ? NEW_PROFILE : null)
    if (!saved && earlier) writeJsonFile(this.#file, this.#profile) // remembered, so it never changes under her feet
  }

  get() {
    return { ...this.#profile }
  }

  /** Change some fields (names cleaned, accent one of ACCENTS); returns the profile. */
  update(changes) {
    this.#profile = this.#cleaned({ ...this.#profile, ...changes }, this.#profile)
    writeJsonFile(this.#file, this.#profile)
    return this.get()
  }

  #cleaned(raw, fallback) {
    const base = fallback ?? raw
    return {
      workshopName: cleanName(raw.workshopName, base.workshopName),
      puppyName: cleanName(raw.puppyName, base.puppyName),
      ownerName: cleanName(raw.ownerName, '') || base.ownerName || '',
      accent: ACCENTS.includes(raw.accent) ? raw.accent : base.accent ?? 'periwinkle',
      firstLaunchDone: raw.firstLaunchDone === true,
      // Where new projects are made unless told otherwise (a folder the person chose, or the suggested one); null: not chosen.
      projectsFolder: typeof raw.projectsFolder === 'string' && path.isAbsolute(raw.projectsFolder) ? raw.projectsFolder.slice(0, 500) : null,
    }
  }
}
