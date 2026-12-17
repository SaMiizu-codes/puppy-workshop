// The preview gets a COPY of the personal data; the installed Workshop's own
// folder is only ever read, and is never touched.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fingerprint, seedPreview } from '../../scripts/preview-seed.js'

const NAME = 'Test Workshop Preview'
let root
let from
let to
const put = (file, text) => {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, text)
}
const seed = (options = {}) => seedPreview({ from, to, previewName: NAME, ...options })

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'workshop-preview-'))
  from = path.join(root, 'Test Workshop')
  to = path.join(root, NAME)
  put(path.join(from, 'projects.json'), '{"projects":[]}')
  put(path.join(from, 'appearance.json'), '{"theme":"dark"}')
  put(path.join(from, 'activity', 'a.json'), 'thoughts')
  put(path.join(from, 'Cache', 'big.bin'), 'not personal data: never copied')
  put(path.join(from, 'code-puppy-settings', 'puppy.cfg'), 'settings: never copied')
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

test('the Workshop\u2019s own data is copied, checked, and nothing else', () => {
  const before = fingerprint(from)
  const result = seed()
  assert.deepEqual(result.copied.sort(), ['activity', 'appearance.json', 'projects.json'])
  assert.ok(result.missing.includes('profile.json'))
  assert.equal(readFileSync(path.join(to, 'appearance.json'), 'utf8'), '{"theme":"dark"}')
  assert.equal(readFileSync(path.join(to, 'activity', 'a.json'), 'utf8'), 'thoughts')
  assert.deepEqual(Object.keys(fingerprint(to)).filter((file) => /Cache|settings/.test(file)), [], 'caches and Code Puppy\u2019s settings stay behind')
  assert.deepEqual(fingerprint(from), before, 'the source is unchanged')
})

test('what the preview already has is kept, so work done while reviewing is not lost', () => {
  seed()
  writeFileSync(path.join(to, 'appearance.json'), '{"theme":"light"}')
  const again = seed()
  assert.deepEqual(again.copied, [])
  assert.ok(again.kept.includes('appearance.json'))
  assert.equal(readFileSync(path.join(to, 'appearance.json'), 'utf8'), '{"theme":"light"}')
})

test('reseeding replaces the preview\u2019s copy, and only the preview\u2019s', () => {
  seed()
  writeFileSync(path.join(to, 'appearance.json'), '{"theme":"light"}')
  const before = fingerprint(from)
  seed({ reseed: true })
  assert.equal(readFileSync(path.join(to, 'appearance.json'), 'utf8'), '{"theme":"dark"}')
  assert.deepEqual(fingerprint(from), before)
})

test('it refuses a target that is not the preview folder, or that overlaps the source', () => {
  assert.throws(() => seedPreview({ from, to: path.join(root, 'elsewhere'), previewName: NAME }), /must be named/)
  assert.throws(() => seedPreview({ from, to: from, previewName: path.basename(from) }), /overlap/)
  assert.throws(() => seedPreview({ from, to: path.join(from, NAME), previewName: NAME }), /overlap/)
  assert.throws(() => seedPreview({ from: path.join(root, NAME, 'x'), to, previewName: NAME }), /overlap/)
  assert.throws(() => seedPreview({ from: path.join(root, 'nothing'), to, previewName: NAME }), /doesn.t exist/)
})
