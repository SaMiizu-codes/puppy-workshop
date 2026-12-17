// ProjectGate, step 1: rules for the NAMES in a project-relative path such as
// "src/App.jsx", checked before anything touches the disk. Pure functions.
//
// Paths use "/" between folders and must stay inside the project: no "..",
// no drive letters, no network or special Windows prefixes (\\server,
// \\?\, \\.\), no ":" (alternate data streams), no device names (CON, NUL,
// COM1...), no trailing dots or spaces (Windows drops them, so "a.txt." would
// open "a.txt"), and no invisible or look-alike characters. The disk checks in
// project-gate.js then make sure each name is the file's exact real name.
import { Blocked, refusal } from './refusals.js'

export const MAX_PATH_CHARS = 1024
export const MAX_DEPTH = 32
const MAX_NAME_CHARS = 255

const DEVICE_NAME = /^(con|prn|aux|nul|com[0-9]|lpt[0-9]|conin\$|conout\$|clock\$)$/
// Control and format characters (zero-width, text-direction), anything that
// is "ignorable" (invisible), and every kind of whitespace except a plain space.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\p{Zl}\p{Zp}]|[^\S ]/u
const NOT_ALLOWED_ON_WINDOWS = /[<>"|?*]/
const INVISIBLE_ALL = new RegExp(INVISIBLE.source, 'gu')

/** A name as it can be safely SHOWN: invisible and text-direction characters made visible as "▯". */
export const visibleName = (name) => name.replace(INVISIBLE_ALL, '\u25af')

// Cyrillic and Greek letters that look like Latin ones (lower case, after NFKC).
const LOOKALIKES = new Map(
  Object.entries({
    а: 'a', в: 'b', е: 'e', ё: 'e', і: 'i', ї: 'i', ј: 'j', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c',
    т: 't', у: 'y', х: 'x', ѕ: 's', ԁ: 'd', һ: 'h', ӏ: 'l', ԛ: 'q', ԝ: 'w', ь: 'b',
    α: 'a', β: 'b', γ: 'y', ε: 'e', η: 'n', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', ω: 'w',
    ı: 'i', ȷ: 'j',
  }),
)

/**
 * What a name "looks like": compatibility forms folded (full-width letters,
 * ligatures), lower case (Windows ignores case), look-alike letters replaced.
 * Used to match protected names, so ".gіt" or "ｎｏｄｅ_ｍｏｄｕｌｅｓ" can't slip past.
 */
export function skeleton(name) {
  return [...name.normalize('NFKC').toLowerCase()].map((char) => LOOKALIKES.get(char) ?? char).join('')
}

const mixesLookalikes = (name) => {
  const folded = name.normalize('NFKC').toLowerCase()
  return /[a-z]/.test(folded) && [...folded].some((char) => LOOKALIKES.has(char))
}

const invalid = (reason) => refusal(Blocked.INVALID_PATH, reason)
const lookalike = (reason) => refusal(Blocked.LOOKALIKE_NAME, reason)

/** Problems with one file or folder name, or null. */
export function checkName(name) {
  if (name === '') return invalid('The path has an empty part (two slashes in a row, or a slash at the start or end).')
  if (name === '.' || name === '..') return invalid('Paths cannot use "." or "..", which could step outside the project.')
  if (name.length > MAX_NAME_CHARS) return invalid('A name in the path is too long.')
  if (INVISIBLE.test(name)) return lookalike('A name has invisible, control or unusual space characters in it.')
  if (name.includes(':')) {
    return invalid('Names cannot contain ":", which Windows uses for drive letters and hidden alternate data streams.')
  }
  if (name.includes('\\')) return invalid('Use "/" between folder names, not "\\".')
  if (name.includes('/')) return invalid('A single name cannot contain "/".') // e.g. a project label
  if (NOT_ALLOWED_ON_WINDOWS.test(name)) return invalid('A name has a character Windows does not allow (< > " | ? *).')
  if (/[. ]$/.test(name)) {
    return invalid('Names cannot end with a dot or a space: Windows quietly drops them, so the name could point at a different file.')
  }
  if (name.startsWith(' ')) return invalid('Names cannot start with a space.')
  // Before the look-alike checks: Windows treats "COM¹" as the device COM1 too.
  const base = name.normalize('NFKC').toLowerCase().split('.')[0].trimEnd()
  if (DEVICE_NAME.test(base)) return refusal(Blocked.DEVICE_NAME, 'That is a reserved Windows device name (like CON, NUL or COM1), not a file.')
  if (name.normalize('NFKC') !== name.normalize('NFC')) {
    return lookalike('A name uses look-alike characters (like full-width letters) that Windows treats as different from the ones they copy.')
  }
  if (mixesLookalikes(name)) {
    return lookalike('A name mixes letters from different alphabets that look the same (like a Cyrillic "і" in ".gіt").')
  }
  if (/\.asar$/i.test(name)) return invalid('Electron archive files (.asar) are not supported: Electron would open them as folders.')
  return null
}

/** Problems with a project-relative path like "src/App.jsx", or null. */
export function checkRelativePath(relativePath) {
  if (typeof relativePath !== 'string' || relativePath === '') return invalid('No file path was given.')
  if (relativePath.length > MAX_PATH_CHARS) return invalid('That path is too long.')
  if (/^[\\/]{2}/.test(relativePath)) {
    return invalid('Network paths (\\\\server) and special Windows paths (\\\\?\\ or \\\\.\\) are not allowed.')
  }
  if (/^[A-Za-z]:/.test(relativePath) || relativePath.startsWith('/') || relativePath.startsWith('\\')) {
    return invalid('Only paths inside the project are allowed, like "src/App.jsx", never full Windows paths.')
  }
  const names = relativePath.split('/')
  if (names.length > MAX_DEPTH) return invalid('That path has too many folders in it.')
  for (const name of names) {
    const problem = checkName(name)
    if (problem) return problem
  }
  return null
}
