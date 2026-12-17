// The engine layer against the REAL installed Code Puppy, in a disposable
// profile (temporary XDG folders and project under %TEMP%\workshop-*), with the
// offline `test` model: no network, no login, the user's own settings and
// conversations untouched.
//
//   node test/integration/engine-live.check.js
//
// Passing this is part of adding a row to src/main/engine/compat.js MANIFEST.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Engine, EngineState } from '../../src/main/engine/engine.js'
import { EngineProcess } from '../../src/main/engine/process.js'
import { installedCodePuppy } from '../../src/main/engine/installed.js'

const root = mkdtempSync(path.join(os.tmpdir(), 'workshop-live-'))
const xdg = Object.fromEntries(['CONFIG', 'DATA', 'CACHE', 'STATE'].map((name) => [`XDG_${name}_HOME`, path.join(root, 'xdg', name.toLowerCase())]))
for (const folder of Object.values(xdg)) mkdirSync(folder, { recursive: true })
const project = path.join(root, 'project')
mkdirSync(project)
writeFileSync(path.join(project, 'hello.txt'), 'hello\n')

const until = async (check, ms) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const value = check()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('timed out')
}

const engine = new Engine({
  cwd: project,
  stateDir: path.join(root, 'workshop-state'),
  installed: installedCodePuppy,
  makeProcess: (options) => new EngineProcess({ ...options, env: xdg, args: ['-m', 'test'] }),
  autoRestart: false,
})
const events = []
engine.on('event', (event) => events.push(event))
let failed = false
try {
  const started = await engine.start()
  console.log('engine:', started.state, started.compat?.status, started.versions)
  assert.equal(started.state, EngineState.READY, started.detail)

  const id = await engine.newSession(project)
  await engine.send(id, '/permissions read-only')
  await until(() => events.some((e) => e.type === 'notice' && e.sessionId === id), 30_000)
  await engine.send(id, 'multi\nline\r\nprompt')
  const asked = await until(() => events.find((e) => e.type === 'question' && e.sessionId === id), 60_000)
  console.log('approval:', asked.question.approval?.tool, asked.question.questions[0].options.map((o) => o.label).join(' / '))
  assert.deepEqual(asked.question.questions[0].options.map((o) => o.label), ['Approve', 'Approve for this session', 'Deny'])
  assert.equal(await engine.interrupt(id), true)
  const ended = await until(() => events.find((e) => e.type === 'turn-ended' && e.sessionId === id), 30_000)
  assert.equal(ended.outcome, 'cancelled')
  const state = await engine.sessionState(id)
  assert.equal(state.items.find((item) => item.kind === 'user')?.text, 'multi\nline\r\nprompt')
  await engine.rename(id, 'live check')
  assert.ok((await engine.listSessions({ query: 'live check' })).some((row) => row.id === id))
  console.log('PASS: real engine, disposable profile')
} catch (error) {
  failed = true
  console.error('FAIL:', error?.message ?? error)
} finally {
  engine.stop()
  await new Promise((resolve) => setTimeout(resolve, 1500))
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
process.exit(failed ? 1 : 0)
