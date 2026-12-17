// The secure entry window: hardened, hidden from capture, answered only by its own page, never keeping the secret.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Channels } from '../../src/shared/channels.js'
import { SECRET_PARTITION, SecretWindow } from '../../src/main/providers/secret-window.js'

const SENTINEL = ['sk', 'live', 'SENTINEL', '9876543210'].join('-') // built, so no secret scanner mistakes a test value for a real key

function setup({ clipboardText = '' } = {}) {
  const handlers = new Map()
  const made = []
  class FakeWindow extends EventEmitter {
    constructor(options) {
      super()
      this.options = options
      this.destroyed = false
      this.contentProtection = null
      this.webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler: (fn) => (this.openHandler = fn) })
      made.push(this)
    }
    removeMenu() {}
    setContentProtection(on) { this.contentProtection = on }
    isDestroyed() { return this.destroyed }
    destroy() {
      this.destroyed = true
      this.emit('closed')
    }
    once(event, fn) { super.once(event, fn) }
  }
  const sessionCalls = []
  const electron = {
    BrowserWindow: FakeWindow,
    ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
    session: { fromPartition: (name) => ({ setPermissionRequestHandler: (fn) => sessionCalls.push({ name, fn }) }) },
  }
  const clipboard = { text: clipboardText, readText() { return this.text }, clear() { this.text = '' } }
  const got = { submitted: [], cancelled: [], loaded: 0 }
  const secret = new SecretWindow(electron, {
    parent: () => 'the-main-window',
    theme: () => 'dark',
    background: () => '#123456',
    preload: 'C:\\app\\preload\\index.cjs',
    load: () => (got.loaded += 1),
    clipboard,
    onSubmit: (id, value) => got.submitted.push({ id, value }),
    onCancel: (id) => got.cancelled.push(id),
  })
  const call = (channel, from, ...args) => handlers.get(channel)({ sender: from }, ...args)
  return { secret, made, got, clipboard, call, sessionCalls }
}

test('it opens as a locked-down modal of its own: no dev tools, no network page, no spell-check, in memory, hidden from capture', () => {
  const { secret, made, sessionCalls, got } = setup()
  secret.open({ id: 'k', title: 'API key for x', label: 'Token' })
  const window = made[0]
  const prefs = window.options.webPreferences
  assert.deepEqual([prefs.sandbox, prefs.contextIsolation, prefs.nodeIntegration, prefs.devTools, prefs.spellcheck, prefs.partition], [true, true, false, false, false, SECRET_PARTITION])
  assert.equal(prefs.preload, 'C:\\app\\preload\\index.cjs')
  assert.deepEqual([window.options.modal, window.options.parent, window.options.resizable], [true, 'the-main-window', false])
  assert.equal(window.contentProtection, true, 'screen capture shows nothing')
  assert.ok(prefs.additionalArguments.some((arg) => arg.endsWith('dark')))
  assert.ok(prefs.additionalArguments.includes('--workshop-window=secret'), 'the one preload then exposes only the secure entry bridge')
  assert.equal(window.openHandler().action, 'deny')
  let allowed = 'unset'
  sessionCalls[0].fn(null, 'media', (value) => (allowed = value))
  assert.equal(allowed, false, 'no permission is ever granted')
  assert.equal(got.loaded, 1)
  assert.equal(secret.isOpen, true)
})

test('only its own page may describe, submit or cancel', async () => {
  const { secret, made, got, call } = setup()
  secret.open({ id: 'k', title: 'T', label: 'L' })
  const stranger = {}
  assert.equal(await call(Channels.SECRET_DESCRIBE, stranger), null)
  assert.equal(await call(Channels.SECRET_SUBMIT, stranger, SENTINEL), false)
  assert.equal(await call(Channels.SECRET_CANCEL, stranger), false)
  assert.deepEqual(got.submitted, [])
  assert.deepEqual(await call(Channels.SECRET_DESCRIBE, made[0].webContents), { title: 'T', label: 'L' })
})

test('what is typed goes once to Code Puppy\u2019s side, the window goes away, and a pasted copy on the clipboard is cleared', async () => {
  const { secret, made, got, call, clipboard } = setup({ clipboardText: SENTINEL })
  secret.open({ id: 'k', title: 'T', label: 'L' })
  assert.equal(await call(Channels.SECRET_SUBMIT, made[0].webContents, '   '), false, 'nothing typed')
  assert.equal(await call(Channels.SECRET_SUBMIT, made[0].webContents, 'x'.repeat(30_000)), false, 'absurdly long')
  assert.equal(await call(Channels.SECRET_SUBMIT, made[0].webContents, 42), false)
  assert.equal(await call(Channels.SECRET_SUBMIT, made[0].webContents, SENTINEL), true)
  assert.deepEqual(got.submitted, [{ id: 'k', value: SENTINEL }])
  assert.deepEqual(got.cancelled, [], 'sending is not cancelling, even though the window closes')
  assert.equal(made[0].destroyed, true)
  assert.equal(secret.isOpen, false)
  assert.equal(clipboard.text, '', 'the clipboard no longer holds it')
  assert.equal(await call(Channels.SECRET_SUBMIT, made[0].webContents, SENTINEL), false, 'and it cannot be sent twice')
})

test('another clipboard text is left alone', async () => {
  const { secret, made, call, clipboard } = setup({ clipboardText: 'my shopping list' })
  secret.open({ id: 'k', title: 'T', label: 'L' })
  await call(Channels.SECRET_SUBMIT, made[0].webContents, SENTINEL)
  assert.equal(clipboard.text, 'my shopping list')
})

test('cancelling, or closing the window, is a cancel; a programmatic close is not', async () => {
  const one = setup()
  one.secret.open({ id: 'a', title: 'T', label: 'L' })
  await one.call(Channels.SECRET_CANCEL, one.made[0].webContents)
  assert.deepEqual(one.got.cancelled, ['a'])

  const two = setup()
  two.secret.open({ id: 'b', title: 'T', label: 'L' })
  two.made[0].emit('closed') // the person pressed the window's own X
  assert.deepEqual(two.got.cancelled, ['b'])

  const three = setup()
  three.secret.open({ id: 'c', title: 'T', label: 'L' })
  three.secret.close()
  assert.deepEqual(three.got.cancelled, [], 'the sign-in ended some other way: nothing more to say to Code Puppy')
  assert.equal(three.made[0].destroyed, true)
})

test('opening a second time replaces the first', () => {
  const { secret, made } = setup()
  secret.open({ id: 'a', title: 'T', label: 'L' })
  secret.open({ id: 'b', title: 'T2', label: 'L2' })
  assert.equal(made.length, 2)
  assert.equal(made[0].destroyed, true)
  assert.equal(secret.isOpen, true)
})
