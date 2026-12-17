// Light or dark: remembered in the Workshop's data folder, light unless she chose dark.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Appearance, TITLE_BARS, WINDOW_COLOURS } from '../../src/main/appearance.js'
import { THEMES } from '../../src/shared/themes.js'

const quiet = { warn() {} }

function withFolder(run) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'workshop-appearance-'))
  try {
    run(folder, path.join(folder, 'appearance.json'))
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

test('light is the default, and nothing is written until she chooses', () => {
  withFolder((folder, file) => {
    assert.equal(new Appearance({ file, log: quiet }).theme, 'light')
    assert.deepEqual(readdirSync(folder), [])
  })
})

test('dark is remembered for the next launch, and light again too', () => {
  withFolder((_folder, file) => {
    new Appearance({ file, log: quiet }).setTheme('dark')
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { theme: 'dark' })
    const next = new Appearance({ file, log: quiet })
    assert.equal(next.theme, 'dark')
    next.setTheme('light')
    assert.equal(new Appearance({ file, log: quiet }).theme, 'light')
  })
})

test('anything else is refused, and an unreadable file is kept aside, never lost', () => {
  withFolder((folder, file) => {
    const appearance = new Appearance({ file, log: quiet })
    for (const odd of ['purple', '', null, 'DARK', { theme: 'dark' }]) {
      assert.throws(() => appearance.setTheme(odd), /Unknown theme/)
    }
    writeFileSync(file, '{"theme":"neon"}')
    assert.equal(new Appearance({ file, log: quiet }).theme, 'light')
    assert.equal(readdirSync(folder).filter((name) => name.startsWith('appearance.json.unreadable-')).length, 1)
  })
})

test('every theme has a window colour and a title bar', () => {
  assert.deepEqual(Object.keys(WINDOW_COLOURS), THEMES)
  assert.deepEqual(Object.keys(TITLE_BARS), THEMES)
})
