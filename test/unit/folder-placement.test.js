// Where new chats start: the project's folder, or the sandbox when it's gone.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FolderPlacement } from '../../src/main/engine/folder-placement.js'

const projects = new Map([
  ['work', { id: 'work', path: 'C:\\Work', found: true }],
  ['gone', { id: 'gone', path: 'C:\\Gone', found: false }],
])

test('a project\u2019s folder when it exists; the sandbox for a missing folder or no project', async () => {
  const calls = []
  const placement = new FolderPlacement({ puppy: { useFolder: (...args) => calls.push(args) }, projects, sandboxDir: 'C:\\Sandbox' })
  for (const id of ['work', 'gone', 'missing', null]) await placement.prepare(id)
  assert.deepEqual(calls, [
    ['C:\\Work', 'work'],
    ['C:\\Sandbox', null],
    ['C:\\Sandbox', null],
    ['C:\\Sandbox', null],
  ])
})
