// Plain helpers for the Files tab (no React).

// The tree's open folders: a Set of lower-cased paths (Windows: capital letters don't matter).
const folderKey = (folder) => folder.toLowerCase()

/** Is `folder` open in the tree? */
export const isOpenIn = (open, folder) => open.has(folderKey(folder))

/** The open folders with `folder` opened, or closed if it was open. */
export function toggledFolder(open, folder) {
  const next = new Set(open)
  if (!next.delete(folderKey(folder))) next.add(folderKey(folder))
  return next
}

/** The open folders plus every folder leading to `relative` ("src", "src/parts" for "src/parts/Jar.jsx"); others untouched. */
export function revealedFolders(open, relative) {
  const parts = relative.split('/').slice(0, -1)
  const leading = parts.map((_, index) => folderKey(parts.slice(0, index + 1).join('/')))
  return new Set([...open, ...leading])
}

/** Whether a folder-list or preview answer worked; otherwise its friendly reason. */
export function unwrap(answer, field) {
  if (!answer?.ok) return { failed: answer?.message ?? 'Something went wrong. Please try again.' }
  const inner = answer[field]
  return inner.ok ? { value: inner } : { refused: inner }
}
