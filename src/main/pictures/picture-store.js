// The pictures the user sent the puppy, kept in the Workshop's app-data folder
// (pictures/<sha256>.<ending>) so a reopened chat can show them again: Code
// Puppy's saved history keeps a message's words, not its pictures. Each one is
// checked from its actual bytes, whatever the window says it is.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { MAX_PICTURE_BYTES, PICTURE_ID, PICTURE_TYPES } from '../../shared/pictures.js'
import { FriendlyError } from '../friendly-error.js'

export class PictureError extends FriendlyError {}

const startsWith = (bytes, signature, at = 0) => signature.every((byte, i) => bytes[at + i] === byte)
const ascii = (text) => [...text].map((char) => char.charCodeAt(0))

/** The picture type its bytes really are (one of PICTURE_TYPES), or null. */
export function sniffPictureType(bytes) {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith(bytes, ascii('GIF87a')) || startsWith(bytes, ascii('GIF89a'))) return 'image/gif'
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return 'image/webp'
  return null
}

export class PictureStore {
  #dir

  constructor({ dir }) {
    this.#dir = dir
  }

  /**
   * Check one picture and keep it (once: the same picture twice is one file).
   * Returns { id, mimeType, data } (`data`: base64, for Code Puppy).
   */
  keep(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) throw new PictureError('One of the pictures is empty.')
    if (bytes.byteLength > MAX_PICTURE_BYTES) {
      throw new PictureError(`One of the pictures is too big (the most is ${Math.floor(MAX_PICTURE_BYTES / 1_000_000)} MB).`)
    }
    const mimeType = sniffPictureType(bytes)
    if (!mimeType) throw new PictureError('One of the pictures isn\u2019t a PNG, JPEG, GIF or WebP picture.')
    const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const id = createHash('sha256').update(buffer).digest('hex')
    const file = this.#fileFor(id, mimeType)
    if (!existsSync(file)) {
      mkdirSync(this.#dir, { recursive: true })
      writeFileSync(`${file}.saving`, buffer)
      renameSync(`${file}.saving`, file)
    }
    return { id, mimeType, data: buffer.toString('base64') }
  }

  /** A kept picture as a data: URL for the window, or null if it's gone (or never was). */
  dataUrl(id) {
    if (!PICTURE_ID.test(id ?? '')) return null
    for (const mimeType of Object.keys(PICTURE_TYPES)) {
      const file = this.#fileFor(id, mimeType)
      if (!existsSync(file)) continue
      try {
        const bytes = readFileSync(file)
        if (sniffPictureType(bytes) !== mimeType) return null
        return `data:${mimeType};base64,${bytes.toString('base64')}`
      } catch {
        return null
      }
    }
    return null
  }

  #fileFor(id, mimeType) {
    if (!PICTURE_ID.test(id)) throw new TypeError('unexpected picture id')
    return path.join(this.#dir, `${id}.${PICTURE_TYPES[mimeType]}`)
  }
}
