// ProjectGate, browsing: what one entry in a folder listing looks like.
// Decided from the entry's NAME and type only; no file is opened. Anything
// that can't be opened safely (a link, a name Windows would misread) is
// marked `kept` with the reason, so the browser can show it greyed out.
import { checkName, visibleName } from './path-rules.js'
import { Blocked, refusal } from './refusals.js'

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
const LINK = refusal(
  Blocked.LINK,
  'This is a link (a shortcut to somewhere else), and links can lead outside the project.',
)
const ODD = refusal(Blocked.NOT_A_FILE, 'This is not an ordinary file or folder.')

function kindOf(dirent) {
  if (dirent.isSymbolicLink()) return 'link'
  if (dirent.isDirectory()) return 'folder'
  if (dirent.isFile()) return 'file'
  return 'other'
}

/** { name, label, path, kind, kept }: `label` is the name safe to show; `kept` is null or a refusal. */
export function describeEntry(dirent, parentNames) {
  const kind = kindOf(dirent)
  const kept = kind === 'link' ? LINK : kind === 'other' ? ODD : checkName(dirent.name)
  return Object.freeze({
    name: dirent.name,
    label: visibleName(dirent.name),
    path: [...parentNames, dirent.name].join('/'),
    kind,
    kept,
  })
}

/** Folders first, then everything else; by name, ignoring case, with numbers in number order. */
export const byFolderThenName = (a, b) =>
  (a.kind === 'folder' ? 0 : 1) - (b.kind === 'folder' ? 0 : 1) || collator.compare(a.name, b.name)
