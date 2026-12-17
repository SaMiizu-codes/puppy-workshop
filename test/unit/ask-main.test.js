// The window's calls to main must always end: a lost or broken reply becomes
// a friendly { ok: false } the screen can show with "Try again", never a
// screen that waits forever (the "Finding that chat..." stall).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { askMain } from '../../src/renderer/src/ask-main.js'

const FALLBACK = 'Biscuit couldn’t find your saved chats just now. Please try again.'
const never = () => new Promise(() => {})

test('a normal answer passes straight through, ok or not', async () => {
  assert.deepEqual(await askMain(async () => ({ ok: true, conversations: [] }), { fallback: FALLBACK }), { ok: true, conversations: [] })
  assert.deepEqual(await askMain(async () => ({ ok: false, message: 'From main' }), { fallback: FALLBACK }), { ok: false, message: 'From main' })
})

test('a call that throws or rejects becomes a friendly failure, not a stuck screen', async () => {
  const rejected = await askMain(() => Promise.reject(new Error("Error invoking remote method 'workshop:list-conversations'")), { fallback: FALLBACK })
  assert.deepEqual(rejected, { ok: false, message: FALLBACK }, 'the technical error is never shown to Alex')
  const thrown = await askMain(() => {
    throw new TypeError('window.workshop is not ready')
  }, { fallback: FALLBACK })
  assert.deepEqual(thrown, { ok: false, message: FALLBACK })
})

test('an answer that never comes ends after the time limit', async () => {
  const started = Date.now()
  const result = await askMain(never, { fallback: FALLBACK, timeoutMs: 50 })
  assert.deepEqual(result, { ok: false, message: FALLBACK })
  assert.ok(Date.now() - started < 1000, 'gave up promptly')
})

test('an answer that arrives after giving up is ignored quietly', async () => {
  let answer
  const late = new Promise((resolve) => (answer = resolve))
  const result = await askMain(() => late, { fallback: FALLBACK, timeoutMs: 20 })
  assert.equal(result.ok, false)
  answer({ ok: true, conversations: [] }) // nothing to see: no throw, no unhandled rejection
  await new Promise((resolve) => setTimeout(resolve, 10))
})

test('a late failure after giving up is ignored quietly too', async () => {
  let fail
  const late = new Promise((_resolve, reject) => (fail = reject))
  assert.equal((await askMain(() => late, { fallback: FALLBACK, timeoutMs: 20 })).ok, false)
  fail(new Error('too late'))
  await new Promise((resolve) => setTimeout(resolve, 10))
})

test('without a time limit it waits as long as main needs (for calls that must not run twice)', async () => {
  const slow = () => new Promise((resolve) => setTimeout(() => resolve({ ok: true, slow: true }), 80))
  assert.deepEqual(await askMain(slow, { fallback: FALLBACK }), { ok: true, slow: true })
})

test('the timer is cleared once answered, so nothing lingers', async () => {
  const result = await askMain(async () => ({ ok: true }), { fallback: FALLBACK, timeoutMs: 60_000 })
  assert.deepEqual(result, { ok: true })
  // If the 60 s timer were left running, node --test would hang here until it fired.
})
