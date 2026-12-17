// How a file's bytes become the editor's text, and back, keeping what the
// file had: a UTF-8 byte-order mark (BOM), and its line endings (CRLF or LF,
// whichever most of its lines use; a file mixing both is saved with that
// one). The editor itself only ever sees plain "\n" lines. Only UTF-8 text is
// opened (content-checks.js decodeText). Pure functions.
import { decodeText } from '../project-gate/content-checks.js'

/** The biggest file the editor opens or saves. */
export const MAX_EDIT_BYTES = 2 * 1024 * 1024

const BOM = Buffer.from([0xef, 0xbb, 0xbf])
const LINE_BREAK = /\r\n?/g

const count = (text, pattern) => text.match(pattern)?.length ?? 0

/** { text (lines joined by "\n"), eol: "\r\n" or "\n", bom, mixed }, or { refused: { code, reason } }. */
export function textOf(bytes) {
  const decoded = decodeText(bytes)
  if (decoded.refused) return decoded
  const crlf = count(decoded.text, /\r\n/g)
  const lf = count(decoded.text, /(?<!\r)\n/g)
  return {
    text: decoded.text.replace(LINE_BREAK, '\n'),
    eol: crlf > lf ? '\r\n' : '\n',
    bom: bytes.subarray(0, BOM.length).equals(BOM),
    mixed: crlf > 0 && lf > 0,
  }
}

/** The bytes to save for `text`, with the file's own line endings and BOM. */
export function bytesOf(text, { eol, bom }) {
  const body = Buffer.from(text.replace(LINE_BREAK, '\n').replaceAll('\n', eol), 'utf8')
  return bom ? Buffer.concat([BOM, body]) : body
}
