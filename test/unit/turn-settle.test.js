import { test } from 'node:test'
import assert from 'node:assert/strict'
import { settleWatcher } from '../../src/renderer/src/turn-settle.js'

const isSettled = async (promise) => Promise.race([promise.then(() => true), new Promise((resolve) => setTimeout(() => resolve(false), 20))])

test('the reply waits for the marker when the answer overtakes the words', async () => {
  const watcher = settleWatcher({ safetyMs: 10_000 })
  const before = watcher.seen
  const waiting = watcher.after(before)
  assert.equal(await isSettled(waiting), false, 'no marker yet: keep the bubble open')
  watcher.mark()
  assert.equal(await isSettled(waiting), true)
})

test('a marker that came first (the usual order) means no wait at all', async () => {
  const watcher = settleWatcher({ safetyMs: 10_000 })
  const before = watcher.seen
  watcher.mark()
  assert.equal(await isSettled(watcher.after(before)), true)
})

test('an older turn\u2019s marker doesn\u2019t count for the next one', async () => {
  const watcher = settleWatcher({ safetyMs: 10_000 })
  watcher.mark()
  const before = watcher.seen
  assert.equal(await isSettled(watcher.after(before)), false)
  watcher.mark()
  assert.equal(await isSettled(watcher.after(before)), true)
})

test('a lost marker only delays closing the bubble, it never hangs', async () => {
  const watcher = settleWatcher({ safetyMs: 30 })
  const started = Date.now()
  await watcher.after(watcher.seen)
  assert.ok(Date.now() - started >= 25)
})
