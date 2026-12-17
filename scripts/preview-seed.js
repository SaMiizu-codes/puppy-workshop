// Gives the development preview a COPY of the Workshop's own personal data
// (its projects, look, names, chat index, thoughts, pictures and old chats),
// so a review shows the real thing without ever opening the installed
// Workshop's folder for writing. Used by scripts/preview.js.
//
// Safety, checked every time:
//   - the target's folder name must be exactly the preview folder's, and it
//     can neither be, nor sit inside, nor contain, the source;
//   - items already in the preview are KEPT (what was changed while
//     reviewing is not overwritten) unless `reseed` is asked for, which only
//     ever removes inside the preview folder;
//   - what was copied is checked file by file (SHA-256) against the source,
//     and the source is fingerprinted before and after: it must not change.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'

/** What the Workshop itself keeps (never caches, Code Puppy's login or settings). */
export const SEED_ITEMS = Object.freeze(['appearance.json', 'projects.json', 'conversations.json', 'profile.json', 'activity', 'pictures', 'code-puppy-storage'])

/** Every file under `target` (or the file itself): { 'relative/path': sha256 }. */
export function fingerprint(target) {
  const found = {}
  const visit = (place, relative) => {
    if (statSync(place).isDirectory()) {
      for (const name of readdirSync(place).sort()) visit(path.join(place, name), path.posix.join(relative, name))
    } else {
      found[relative] = createHash('sha256').update(readFileSync(place)).digest('hex')
    }
  }
  visit(target, '')
  return found
}

const inside = (folder, place) => {
  const relative = path.relative(path.resolve(folder).toLowerCase(), path.resolve(place).toLowerCase())
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

/**
 * Copy what the preview doesn't have yet from `from` to `to`.
 * Returns { copied: [item], kept: [item], missing: [item] }; throws if anything is unsafe or doesn't match.
 */
export function seedPreview({ from, to, previewName, reseed = false, items = SEED_ITEMS }) {
  if (path.basename(to) !== previewName) throw new Error(`Refusing: the preview folder must be named "${previewName}".`)
  if (inside(from, to) || inside(to, from)) throw new Error('Refusing: the preview folder and the source folder overlap.')
  if (!existsSync(from)) throw new Error(`Nothing to copy: ${from} doesn't exist.`)
  mkdirSync(to, { recursive: true })
  const before = Object.fromEntries(items.filter((item) => existsSync(path.join(from, item))).map((item) => [item, fingerprint(path.join(from, item))]))
  const result = { copied: [], kept: [], missing: items.filter((item) => !(item in before)) }
  for (const item of Object.keys(before)) {
    const target = path.join(to, item)
    if (reseed) rmSync(target, { recursive: true, force: true })
    if (existsSync(target)) {
      result.kept.push(item)
      continue
    }
    cpSync(path.join(from, item), target, { recursive: true, errorOnExist: true, force: false })
    const copy = fingerprint(target)
    if (JSON.stringify(copy) !== JSON.stringify(before[item])) throw new Error(`The copy of ${item} doesn't match the original.`)
    result.copied.push(item)
  }
  for (const [item, prints] of Object.entries(before)) {
    if (JSON.stringify(fingerprint(path.join(from, item))) !== JSON.stringify(prints)) throw new Error(`${item} in the source changed while copying: stopping.`)
  }
  return result
}
