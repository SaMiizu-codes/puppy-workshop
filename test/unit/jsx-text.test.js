// In JSX text, "\u2019" is NOT an escape: it shows those six characters. This
// slipped in more than once while writing the Workshop, so every .jsx file is
// checked: escapes belong inside JS strings, real characters in JSX text.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RENDERER = fileURLToPath(new URL('../../src/renderer/src/', import.meta.url))
const ESCAPE_IN_TEXT = [/>[^<{]*\\u[0-9a-fA-F]{4}/, /^\s+[A-Za-z(][^'"`{}=]*\\u[0-9a-fA-F]{4}/]

test('no unicode escapes in JSX text', () => {
  const files = readdirSync(RENDERER, { recursive: true }).filter((name) => name.endsWith('.jsx'))
  assert.ok(files.length > 20)
  const found = []
  for (const name of files) {
    readFileSync(path.join(RENDERER, name), 'utf8')
      .split('\n')
      .forEach((line, index) => {
        if (ESCAPE_IN_TEXT.some((pattern) => pattern.test(line))) found.push(`${name}:${index + 1}: ${line.trim()}`)
      })
  }
  assert.deepEqual(found, [])
})
