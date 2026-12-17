// Checks on bytes already read (never on the disk): is it UTF-8 text the
// editor can open? Used by files/text-format.js.
import { Blocked, refusal } from './refusals.js'

// Text files have tabs, line breaks, form feeds and the odd ESC (colour codes); not other control bytes.
const BINARY_CONTROLS = /[\x01-\x08\x0E-\x1A\x1C-\x1F\x7F]/
const utf8 = new TextDecoder('utf-8', { fatal: true }) // also drops a leading UTF-8 BOM

/** The bytes as text, or a refusal if they aren't UTF-8 text. */
export function decodeText(bytes) {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    return { refused: refusal(Blocked.NOT_UTF8, 'The file is saved as UTF-16. Only UTF-8 text files can be opened here.') }
  }
  if (bytes.includes(0)) return { refused: refusal(Blocked.BINARY, 'This looks like a binary file (it contains zero bytes), not text.') }
  let text
  try {
    text = utf8.decode(bytes)
  } catch {
    return { refused: refusal(Blocked.NOT_UTF8, 'The file is not valid UTF-8 text.') }
  }
  if (BINARY_CONTROLS.test(text)) {
    return { refused: refusal(Blocked.BINARY, 'This looks like a binary file (it contains control characters text files do not have).') }
  }
  return { text }
}
