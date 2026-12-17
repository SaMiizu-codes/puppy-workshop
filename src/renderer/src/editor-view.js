// Plain helpers for the user's editor (no React, no CodeMirror). Paths are
// project-relative with "/" ("src/App.jsx"); main checks every one again.

const key = (relative) => relative.toLowerCase()
const TROUBLE = 'Something went wrong. Please try again.'

/** A main-process answer ({ ok: true, ... }), or an Error carrying its friendly words. */
export async function answerOf(call) {
  let answer
  try {
    answer = await call()
  } catch {
    throw new Error(TROUBLE)
  }
  if (!answer?.ok) throw new Error(answer?.message ?? TROUBLE)
  return answer
}

/** The last name in a path: "App.jsx" for "src/App.jsx". */
export const nameOf = (relative) => relative.split('/').at(-1)

/** The folder a path is in ("" for the project's top). */
export const folderOf = (relative) => relative.split('/').slice(0, -1).join('/')

/** Are these the same item? (Windows: capital letters don't matter.) */
export const sameItem = (a, b) => key(a) === key(b)

/** Is `relative` the item `item`, or inside it? (Windows: capital letters don't matter.) */
export const isWithin = (relative, item) => key(relative) === key(item) || key(relative).startsWith(`${key(item)}/`)

/** Where `relative` is after `from` was renamed or moved to `to`, or null if it wasn't affected. */
export const movedPath = (relative, from, to) => (isWithin(relative, from) ? `${to}${relative.slice(from.length)}` : null)

// The editor's syntax colours, by file ending.
const LANGUAGES = Object.freeze({
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx',
  ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'tsx',
  json: 'json', md: 'markdown', markdown: 'markdown', css: 'css',
  html: 'html', htm: 'html', py: 'python', sql: 'sql',
})

/** Which language a file is written in, for its colours, or null for plain text. */
export function languageOf(relative) {
  const ending = /\.([^./]+)$/.exec(nameOf(relative))?.[1]?.toLowerCase()
  return (ending && LANGUAGES[ending]) ?? null
}

// File endings that make a bit of code in chat a file reference ("console.log" is not one).
const FILE_ENDINGS = new Set([
  ...Object.keys(LANGUAGES),
  'txt', 'yml', 'yaml', 'toml', 'cfg', 'ini', 'xml', 'svg', 'scss', 'less', 'vue', 'svelte',
  'sh', 'bat', 'cmd', 'ps1', 'rs', 'go', 'java', 'kt', 'c', 'h', 'cpp', 'cs', 'rb', 'php', 'lock',
])
// "src/App.jsx", "./src/App.jsx:42" or "src\App.jsx:42:7": names, then an optional line (and column).
const REFERENCE = /^(?:\.[\\/])?((?:[\w@.-]+[\\/])*[\w@.-]+\.([A-Za-z0-9]+))(?::(\d{1,7})(?::\d{1,7})?)?$/

/**
 * A file named in the puppy's reply (inline code like `src/App.jsx:42`), as
 * { path, line } (line 0: no line given), or null if it doesn't look like
 * one. A full path inside `projectFolder` counts too; nothing outside it.
 */
export function fileReferenceOf(text, projectFolder = '') {
  let wanted = text.trim()
  if (/^[A-Za-z]:[\\/]/.test(wanted)) {
    const full = wanted.replace(/\//g, '\\')
    const folder = projectFolder.replace(/\//g, '\\').replace(/\\+$/, '')
    if (!folder || !key(full).startsWith(`${key(folder)}\\`)) return null
    wanted = full.slice(folder.length + 1)
  }
  const found = REFERENCE.exec(wanted)
  if (!found || !FILE_ENDINGS.has(found[2].toLowerCase())) return null
  const path = found[1].replace(/\\/g, '/')
  if (path.split('/').some((name) => name === '.' || name === '..')) return null
  return { path, line: Number(found[3] ?? 0) }
}
