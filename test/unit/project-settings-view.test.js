// The words in a project's settings (the gear): Code Puppy's own permission mode, said plainly.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { permissionText } from '../../src/renderer/src/project-settings-view.js'

test('each of Code Puppy\u2019s permission modes is said plainly', () => {
  assert.match(permissionText('read-only').text, /asks you before every file change and every command/)
  assert.match(permissionText('auto').text, /considers safe, and asks about the rest/)
  assert.match(permissionText('full').text, /without asking/)
  for (const mode of ['read-only', 'auto', 'full']) assert.equal(permissionText(mode).known, true)
})

test('a mode this Workshop doesn\u2019t know is shown as Code Puppy named it; none yet says how to find out', () => {
  assert.deepEqual(permissionText('paranoid'), { text: 'Code Puppy\'s permission mode is "paranoid".', known: true })
  const unknown = permissionText(null)
  assert.equal(unknown.known, false)
  assert.match(unknown.text, /\/permissions/)
})
