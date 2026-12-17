// The engine layer end to end against the fake engine: authentication,
// sessions, a turn with thoughts, a native approval, stop, and reconnects.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startFakeEngine } from '../helpers/fake-engine.js'
import { EngineClient, EngineRequestError } from '../../src/main/engine/client.js'
import { Engine, EngineState } from '../../src/main/engine/engine.js'
import { EngineProcess, EngineStartError, readyUrl } from '../../src/main/engine/process.js'

const FAKE_EXE = fileURLToPath(new URL('../helpers/fake-engine-process.js', import.meta.url))
const until = async (check, ms = 5000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const value = check()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('timed out')
}

test('only a loopback address is ever accepted from the engine', () => {
  assert.equal(readyUrl('Web UI running at http://127.0.0.1:51883/'), 'http://127.0.0.1:51883/')
  assert.equal(readyUrl('Prompts entered in the browser run here.'), null)
  assert.throws(() => readyUrl('Web UI running at http://10.0.0.5:51883/'), EngineStartError)
})

test('EngineProcess: token file, ready line, refusals, and clean-up', async () => {
  const stateDir = mkdtempSync(path.join(os.tmpdir(), 'workshop-engine-'))
  const cwd = os.tmpdir() // not stateDir: a process still shutting down would lock it on Windows
  try {
    const ready = new EngineProcess({ command: process.execPath, args: [FAKE_EXE, 'ready'], cwd, stateDir })
    const { url, token } = await ready.start()
    assert.equal(url, 'http://127.0.0.1:65000/')
    assert.match(token, /^[\w-]{43}$/)
    assert.ok(existsSync(path.join(stateDir, 'engine-token')))
    const exited = new Promise((resolve) => ready.once('exit', resolve))
    ready.stop()
    assert.equal((await exited).expected, true)
    assert.equal(existsSync(path.join(stateDir, 'engine-token')), false, 'the token file is removed')

    const remote = new EngineProcess({ command: process.execPath, args: [FAKE_EXE, 'remote'], cwd, stateDir })
    await assert.rejects(remote.start(), /non-local address/)

    const crash = new EngineProcess({ command: process.execPath, args: [FAKE_EXE, 'crash'], cwd, stateDir })
    await assert.rejects(crash.start(), /stopped while starting \(exit code 3\)/)

    const silent = new EngineProcess({ command: process.execPath, args: [FAKE_EXE, 'silent'], cwd, stateDir, timeoutMs: 500 })
    await assert.rejects(silent.start(), /took longer/)

    await assert.rejects(new EngineProcess({ command: null, cwd, stateDir }).start(), /isn.t installed/)
  } finally {
    rmSync(stateDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})

test('EngineClient: token on every call, socket with token and origin', async () => {
  const fake = await startFakeEngine()
  try {
    const wrong = new EngineClient({ url: fake.url, token: 'w'.repeat(43) })
    await assert.rejects(wrong.get('/api/state'), (error) => error instanceof EngineRequestError && error.status === 403)
    await assert.rejects(wrong.connect(), /refused/)
    wrong.close()

    const client = new EngineClient({ url: fake.url, token: fake.token })
    const state = await client.get('/api/state')
    assert.equal(state.type, 'snapshot')
    const messages = []
    client.on('message', (m) => messages.push(m))
    await client.connect()
    await until(() => messages.some((m) => m.type === 'snapshot'))
    client.close()
  } finally {
    await fake.close()
  }
})

function engineFor(fake, overrides = {}) {
  return new Engine({
    cwd: 'C:\\fixture',
    stateDir: os.tmpdir(),
    installed: () => ({ command: 'code-puppy', codePuppy: '1.0.6', pax: '0.81.0' }),
    makeProcess: () => {
      const listeners = {}
      return {
        start: async () => ({ url: fake.url, token: fake.token }),
        on: (name, fn) => (listeners[name] = fn),
        stop: () => {},
        outputTail: '',
        crash: (info) => listeners.exit?.(info),
      }
    },
    autoRestart: false,
    ...overrides,
  })
}

test('Engine: verified start, a turn with thoughts, a native approval and stop', async () => {
  const fake = await startFakeEngine()
  const engine = engineFor(fake)
  const events = []
  engine.on('event', (e) => events.push(e))
  try {
    const started = await engine.start()
    assert.equal(started.state, EngineState.READY)
    assert.equal(started.compat.status, 'verified')
    assert.equal(started.versions.running, '1.0.6')

    const id = await engine.newSession('C:\\projects\\demo')
    assert.equal(fake.sessions.get(id).workspace, 'C:\\projects\\demo')
    await engine.rename(id, 'Demo chat')
    assert.deepEqual((await engine.listSessions({ query: 'Demo' })).map((s) => s.id), [id])

    // A plain turn: thoughts and answer stream, then the turn ends.
    const text = 'line one\nline two\r\n\ttabbed \u2014 \u00e9moji \ud83d\udc36'
    await engine.send(id, text)
    await until(() => events.some((e) => e.type === 'turn-ended' && e.sessionId === id))
    assert.equal(fake.sent.find((call) => call.path.endsWith('/input')).body.text, text, 'the prompt goes out exactly as typed')
    assert.ok(events.some((e) => e.type === 'item' && e.item.kind === 'thinking' && e.sessionId === id))

    // A turn that writes: the native approval arrives with all its choices; the answer goes back unchanged.
    await engine.send(id, 'please write a file')
    const asked = await until(() => events.find((e) => e.type === 'question' && e.sessionId === id))
    assert.deepEqual(asked.question.questions[0].options.map((o) => o.label), ['Approve', 'Approve for this session', 'Deny'])
    await engine.answer(id, asked.question.id, { choices: { [asked.question.questions[0].header]: ['Approve for this session'] } })
    assert.deepEqual(fake.sent.at(-1).body, { answers: [{ header: asked.question.questions[0].header, selected: ['Approve for this session'] }] })
    await until(() => events.filter((e) => e.type === 'turn-ended' && e.sessionId === id).length === 2)

    // Stop while an approval waits.
    await engine.send(id, 'write again')
    await until(() => events.filter((e) => e.type === 'question').length === 2)
    assert.equal(await engine.interrupt(id), true)
    const last = await until(() => events.filter((e) => e.type === 'turn-ended' && e.sessionId === id)[2])
    assert.equal(last.outcome, 'cancelled')
    assert.ok(events.some((e) => e.type === 'question-closed'))

    // A bare command whose form the window shows instead.
    assert.deepEqual(await engine.send(id, '/permissions'), { menu: 'permissions' })

    await engine.deleteSession(id)
    assert.equal(fake.sessions.has(id), false)
  } finally {
    engine.stop()
    await fake.close()
  }
})

test('Engine: missing, too old, unknown protocol, and a crash', async () => {
  const fake = await startFakeEngine()
  try {
    const missing = engineFor(fake, { installed: () => ({ command: null, codePuppy: null, pax: null }) })
    assert.equal((await missing.start()).state, EngineState.MISSING)

    const old = engineFor(fake, { installed: () => ({ command: 'code-puppy', codePuppy: '0.0.945', pax: null }) })
    assert.equal((await old.start()).state, EngineState.UNSUPPORTED)

    const strange = await startFakeEngine({ snapshot: { type: 'hello' } })
    const unknown = engineFor(strange, { installed: () => ({ command: 'code-puppy', codePuppy: '1.3.0', pax: '0.90.0' }) })
    const judged = await unknown.start()
    assert.equal(judged.state, EngineState.UNSUPPORTED)
    assert.match(judged.detail, /doesn.t understand yet/)
    unknown.stop()
    await strange.close()

    let process
    const crashing = engineFor(fake, {
      makeProcess: () => {
        const listeners = {}
        process = { start: async () => ({ url: fake.url, token: fake.token }), on: (n, fn) => (listeners[n] = fn), stop: () => {}, outputTail: '', crash: (i) => listeners.exit(i) }
        return process
      },
    })
    await crashing.start()
    process.crash({ code: 1, signal: null, expected: false })
    assert.equal(crashing.state.state, EngineState.ERROR)
    assert.match(crashing.state.detail, /stopped unexpectedly/)
    await assert.rejects(async () => crashing.listSessions(), /isn.t running/)
  } finally {
    await fake.close()
  }
})

test('the client reconnects after a resync and re-sends what it watches', async () => {
  const fake = await startFakeEngine()
  const client = new EngineClient({ url: fake.url, token: fake.token })
  try {
    let opens = 0
    client.on('open', () => opens++)
    await client.connect()
    client.watch(['a', 'b'])
    fake.resync()
    await until(() => opens === 2, 3000)
  } finally {
    client.close()
    await fake.close()
  }
})
