// The Files tab's plain helpers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isOpenIn, revealedFolders, toggledFolder, unwrap } from '../../src/renderer/src/files-view.js'

test('the tree opens the folders leading to a file, and leaves the others as they were', () => {
  const before = toggledFolder(toggledFolder(new Set(), 'docs'), 'assets') // two opened
  const after = revealedFolders(toggledFolder(before, 'assets'), 'src/parts/deep/Jar.jsx') // one closed, then a chat link
  assert.deepEqual([...after].sort(), ['docs', 'src', 'src/parts', 'src/parts/deep'])
  assert.ok(!isOpenIn(after, 'assets'), 'a closed folder stays closed')
  assert.ok(isOpenIn(after, 'SRC/Parts'), 'capital letters do not matter (Windows)')
  assert.deepEqual([...revealedFolders(before, 'README.md')], [...before], 'a file at the top opens nothing')
  assert.ok(!before.has('src'), 'the old set is not changed')
})

test('answers from the main process unwrap into a value, a refusal or a friendly failure', () => {
  assert.deepEqual(unwrap({ ok: true, listing: { ok: true, entries: [] } }, 'listing'), { value: { ok: true, entries: [] } })
  assert.deepEqual(unwrap({ ok: true, listing: { ok: false, reason: 'nope' } }, 'listing'), { refused: { ok: false, reason: 'nope' } })
  assert.deepEqual(unwrap({ ok: false, message: 'switched off' }, 'listing'), { failed: 'switched off' })
  assert.match(unwrap(undefined, 'listing').failed, /went wrong/)
})
