// M6 pieces: plan mode read from Code Puppy's own words, usage said plainly,
// forks recorded with their parent's turns, and the chat connection's
// switches going through Code Puppy's own commands (against the fake engine).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EnginePuppy } from '../../src/main/engine/engine-puppy.js'
import { planStateOf } from '../../src/main/engine/describe.js'
import { Engine } from '../../src/main/engine/engine.js'
import { ChatIndex } from '../../src/main/chat-index.js'
import { usageText } from '../../src/renderer/src/usage-text.js'
import { startFakeEngine } from '../helpers/fake-engine.js'

test('plan mode, from Code Puppy\u2019s own notices (runtime/plan_mode.py)', () => {
  assert.equal(planStateOf('Plan mode is on (read-only tools and planning). Use /plan off or Shift+Tab to exit.'), true)
  assert.equal(planStateOf('Plan mode on: read-only tools and planning until you approve the plan.'), true)
  assert.equal(planStateOf('Plan mode off: normal permissions apply.'), false)
  assert.equal(planStateOf('Plan mode is off. Use /plan on or Shift+Tab to enter.'), false)
  assert.equal(planStateOf('Unknown command'), null)
  assert.equal(planStateOf(undefined), null)
})

test('usage, said plainly', () => {
  assert.equal(usageText(null), '')
  assert.equal(usageText({ contextTokens: 12345, contextWindow: 200000, cost: 0.01234, costIsLowerBound: false }), 'Context 12,345 of 200,000 tokens (6%) \u00b7 estimated cost $0.0123')
  assert.equal(usageText({ contextTokens: 50, contextWindow: null, cost: 0.5, costIsLowerBound: true }), 'Context 50 tokens \u00b7 estimated cost at least $0.5000')
  assert.equal(usageText({ contextTokens: null, contextWindow: null, cost: null }), '')
})

test('a fork gets its own card with its parent\u2019s turns and stops', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'workshop-fork-'))
  try {
    const index = new ChatIndex({ file: path.join(dir, 'c.json'), log: { warn() {} } })
    index.start({ id: 'a', projectId: 'p', firstMessage: 'Cookie plans' })
    index.finishTurn('a', { stopped: true })
    index.finishTurn('a')
    const fork = index.startFork({ id: 'b', from: 'a' })
    assert.deepEqual([fork.title, fork.projectId, fork.turns, fork.stopped], ['Fork of Cookie plans', 'p', 2, [0]])
    assert.equal(index.startFork({ id: 'c', from: 'missing' }), null)
    assert.equal(index.startFork({ id: 'b', from: 'a' }), null, 'never twice')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('permission mode goes through /permissions; unknown modes are refused before anything is sent', async () => {
  const fake = await startFakeEngine()
  const engine = new Engine({
    cwd: 'C:\\fixture',
    stateDir: os.tmpdir(),
    installed: () => ({ command: 'code-puppy', codePuppy: '1.0.6', pax: '0.81.0' }),
    makeProcess: () => ({ start: async () => ({ url: fake.url, token: fake.token }), on: () => {}, stop: () => {}, outputTail: '' }),
    autoRestart: false,
  })
  const puppy = new EnginePuppy({ engine, folder: 'C:\\fixture' })
  try {
    await puppy.start()
    await puppy.setPermissions(null, 'auto')
    assert.equal(fake.sent.at(-1).body.text, '/permissions auto')
    assert.equal(puppy.state.permissionMode, 'auto')
    const before = fake.sent.length
    await assert.rejects(puppy.setPermissions(null, 'yolo; rm'), /permission modes/)
    assert.equal(fake.sent.length, before)
    assert.equal(await puppy.steer('more please'), false, 'nothing to steer when no reply is being written')
  } finally {
    puppy.dispose()
    await fake.close()
  }
})
