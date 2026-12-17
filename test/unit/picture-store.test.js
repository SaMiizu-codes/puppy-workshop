import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PictureError, PictureStore, sniffPictureType } from '../../src/main/pictures/picture-store.js'
import { fitWithin, MAX_PICTURE_BYTES, pictureProblem } from '../../src/shared/pictures.js'

// The first bytes of each kind of picture, plus a little "picture" after them.
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 4, 5])
const GIF = new TextEncoder().encode('GIF89a-tiny')
const WEBP = new TextEncoder().encode('RIFF\u0004\u0000\u0000\u0000WEBPVP8 ')
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

let root
let store
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'workshop-pictures-'))
  store = new PictureStore({ dir: path.join(root, 'pictures') })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

test('a picture is known by its bytes, never by what it claims to be', () => {
  assert.equal(sniffPictureType(PNG), 'image/png')
  assert.equal(sniffPictureType(JPEG), 'image/jpeg')
  assert.equal(sniffPictureType(GIF), 'image/gif')
  assert.equal(sniffPictureType(WEBP), 'image/webp')
  assert.equal(sniffPictureType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')), null)
  assert.equal(sniffPictureType(new TextEncoder().encode('RIFF....WAVE')), null, 'a sound file is not a picture')
  assert.equal(sniffPictureType(Uint8Array.from([0x89, 0x50])), null, 'cut short')
})

test('kept pictures are stored once, under their fingerprint, and come back for the window', () => {
  const kept = store.keep(PNG)
  assert.deepEqual(kept, { id: sha256(PNG), mimeType: 'image/png', data: Buffer.from(PNG).toString('base64') })
  assert.deepEqual(store.keep(PNG), kept, 'the same picture again')
  assert.deepEqual(readdirSync(path.join(root, 'pictures')), [`${kept.id}.png`])
  assert.equal(store.dataUrl(kept.id), `data:image/png;base64,${kept.data}`)
  assert.equal(store.keep(WEBP).mimeType, 'image/webp')
  assert.equal(store.keep(JPEG).mimeType, 'image/jpeg')
  assert.equal(store.keep(GIF).mimeType, 'image/gif')
})

test('empty, oversized and non-picture files are refused in plain words, and nothing is kept', () => {
  assert.throws(() => store.keep(new Uint8Array(0)), PictureError)
  assert.throws(() => store.keep('not bytes'), PictureError)
  const huge = new Uint8Array(MAX_PICTURE_BYTES + 1)
  huge.set(PNG)
  assert.throws(() => store.keep(huge), /too big/)
  assert.throws(() => store.keep(new TextEncoder().encode('<svg/>')), /isn.t a PNG, JPEG, GIF or WebP/)
  assert.equal(existsSync(path.join(root, 'pictures')), false)
})

test('a picture that is gone, swapped or asked for by an odd id is just not there', () => {
  assert.equal(store.dataUrl(sha256(PNG)), null, 'never kept')
  assert.equal(store.dataUrl('../../secrets'), null)
  assert.equal(store.dataUrl(null), null)
  const { id } = store.keep(PNG)
  writeFileSync(path.join(root, 'pictures', `${id}.png`), '<svg/>') // no longer a PNG
  assert.equal(store.dataUrl(id), null)
})

test('the window checks a file before reading it, and shrinks only what is too big', () => {
  assert.equal(pictureProblem({ type: 'image/png', size: 10 }), '')
  assert.match(pictureProblem({ type: 'image/svg+xml', size: 10 }), /PNG, JPEG, GIF or WebP/)
  assert.match(pictureProblem({ type: 'image/png', size: 0 }), /empty/)
  assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 })
  assert.deepEqual(fitWithin(4096, 1024), { width: 2048, height: 512 })
  assert.deepEqual(fitWithin(10, 40_000), { width: 1, height: 2048 })
})
