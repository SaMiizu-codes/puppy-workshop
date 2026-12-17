// What the editor can open: UTF-8 text only (content-checks.js decodeText).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeText } from '../../src/main/project-gate/content-checks.js'
import { Blocked } from '../../src/main/project-gate/refusals.js'

const bytes = (value) => (typeof value === 'string' ? Buffer.from(value, 'utf8') : Buffer.from(value))

test('UTF-8 text passes, and a UTF-8 byte-order mark is dropped', () => {
  assert.deepEqual(decodeText(bytes('hello\r\n\tworld\u00e9 \u{1f436}\n')), { text: 'hello\r\n\tworld\u00e9 \u{1f436}\n' })
  assert.deepEqual(decodeText(bytes([0xef, 0xbb, 0xbf, 0x68, 0x69])), { text: 'hi' })
  assert.deepEqual(decodeText(bytes('')), { text: '' })
  assert.deepEqual(decodeText(bytes('\x1b[32mgreen\x1b[0m\f')), { text: '\x1b[32mgreen\x1b[0m\f' }, 'colour codes and form feeds are text')
})

test('binary files, UTF-16 and invalid UTF-8 are refused', () => {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]
  assert.equal(decodeText(bytes(png)).refused.code, Blocked.BINARY)
  assert.equal(decodeText(bytes('text\u0007bell')).refused.code, Blocked.BINARY)
  assert.equal(decodeText(bytes([0xff, 0xfe, 0x68, 0x00])).refused.code, Blocked.NOT_UTF8)
  assert.equal(decodeText(bytes([0xfe, 0xff, 0x00, 0x68])).refused.code, Blocked.NOT_UTF8)
  assert.equal(decodeText(bytes([0x63, 0x61, 0x66, 0xe9])).refused.code, Blocked.NOT_UTF8, 'Latin-1 "caf\u00e9"')
  assert.equal(decodeText(bytes([0xc0, 0xaf])).refused.code, Blocked.NOT_UTF8, 'overlong encoding')
  assert.equal(decodeText(bytes([0xed, 0xa0, 0x80])).refused.code, Blocked.NOT_UTF8, 'lone surrogate')
})

test('files with what look like secrets open like any other (no Workshop privacy rules)', () => {
  const text = `AWS_KEY=${'AKIA'}ABCDEFGHIJKLMNOP\n-----BEGIN ${'PRIVATE'} KEY-----\n`
  assert.deepEqual(decodeText(bytes(text)), { text })
})
