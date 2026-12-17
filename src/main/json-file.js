// Small, careful JSON files in the Workshop's own app-data folder.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Read a saved JSON file. Returns null if there isn't one yet.
 * A file that can't be read is NEVER thrown away: it is renamed to
 * `<file>.unreadable-<time>` (so it can be rescued) and null is returned.
 */
export function readJsonFile(file, { isValid = () => true, log = console } = {}) {
  if (!existsSync(file)) return null
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    if (!isValid(data)) throw new Error('unexpected contents')
    return data
  } catch (error) {
    const backup = `${file}.unreadable-${Date.now()}`
    renameSync(file, backup)
    log.warn(`[workshop] couldn't read ${file} (${error.message}); kept it as ${backup}`)
    return null
  }
}

/** Write to a temporary file first, then swap it in, so a crash can't leave half a file. */
export function writeJsonFile(file, data) {
  mkdirSync(path.dirname(file), { recursive: true })
  const temporary = `${file}.saving`
  writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  renameSync(temporary, file)
}
