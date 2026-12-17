// Dropped files and folders travel the way Code Puppy's own composer sends
// them: as `@path` lines after the message (its tools then read them). This
// module owns that format both ways: writing it, and splitting it back off a
// saved message so the chat shows what was typed plus the names dropped.
import path from 'node:path'

const quoted = (full) => (/\s/.test(full) ? `@"${full}"` : `@${full}`)
const MENTION = /^@(?:"([^"\r\n]+)"|(\S+))$/

/** `text` with the dropped `blocks` ([{ path }]) added as `@path` lines. */
export function withDroppedPaths(text, blocks = []) {
  const paths = blocks.map((block) => block?.path).filter((value) => typeof value === 'string' && value)
  if (!paths.length) return text
  return [text, paths.map(quoted).join('\n')].filter(Boolean).join('\n\n')
}

/**
 * Split the `@path` lines a message ended with back off: { text, dropped: [{ name }] }.
 * Only a trailing block made entirely of `@` lines counts (an `@` someone
 * typed mid-message stays in the text).
 */
export function readDroppedPaths(saved) {
  const full = String(saved ?? '')
  const cut = full.lastIndexOf('\n\n')
  const [text, tail] = cut === -1 ? ['', full] : [full.slice(0, cut), full.slice(cut + 2)]
  const lines = tail.split('\n')
  const paths = lines.map((line) => MENTION.exec(line.trim())).map((match) => match && (match[1] ?? match[2]))
  if (!lines.length || paths.some((found) => !found)) return { text: full, dropped: [] }
  return { text, dropped: paths.map((found) => ({ name: path.win32.basename(found) || found })) }
}
