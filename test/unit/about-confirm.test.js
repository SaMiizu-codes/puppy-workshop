// An update of Code Puppy is never installed without her yes: every install goes through
// About.confirmInstall (a Windows question), and a "no" or Cancel means nothing is installed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { About } from '../../src/main/engine/about.js'

const aboutWith = (answer) => {
  const asked = []
  const about = new About({
    workshopVersion: '0.0.0',
    engine: { state: {}, pageUrl: () => null },
    updates: { previous: null },
    ask: async (options) => (asked.push(options), answer),
    openWindow: () => {},
  })
  return { about, asked }
}

test('a checked version asks first, with Cancel as the other button, and a no installs nothing', async () => {
  const no = aboutWith(false)
  assert.equal(await no.about.confirmInstall('1.0.6', false), false)
  assert.equal(no.asked.length, 1, 'she was asked')
  assert.deepEqual(no.asked[0].buttons, ['Install', 'Cancel'])
  assert.equal(await aboutWith(true).about.confirmInstall('1.0.6', false), true)
})

test('a version the Workshop was not checked with is refused outright, without even asking, until she ticks "I understand"', async () => {
  const { about, asked } = aboutWith(true)
  assert.equal(await about.confirmInstall('9.9.9', false), false)
  assert.equal(asked.length, 0)
  assert.equal(await about.confirmInstall('9.9.9', true), true)
  assert.equal(asked[0].type, 'warning')
  assert.match(asked[0].detail, /hasn.t been checked/)
})

test('going back asks too', async () => {
  const { about, asked } = aboutWith(false)
  assert.equal(await about.confirmInstall('1.0.6', true, true), false)
  assert.deepEqual(asked[0].buttons, ['Go back', 'Cancel'])
})

test('nothing in the app installs on its own: only the two answered-by-her handlers call install or rollback', () => {
  const root = path.join(process.cwd(), 'src', 'main')
  const callers = readdirSync(root, { recursive: true })
    .filter((file) => file.endsWith('.js'))
    .filter((file) => /\.updates\.(install|rollback)\(/.test(readFileSync(path.join(root, file), 'utf8')))
  assert.deepEqual(callers, ['ipc.js'])
  const ipc = readFileSync(path.join(root, 'ipc.js'), 'utf8')
  for (const call of ['about.updates.install(', 'about.updates.rollback(']) {
    const before = ipc.slice(0, ipc.indexOf(call))
    assert.ok(before.lastIndexOf('about.confirmInstall(') > before.lastIndexOf('handle(Channels.'), `${call} comes only after her answer`)
  }
  const timers = readdirSync(root, { recursive: true })
    .filter((file) => file.endsWith('.js'))
    .filter((file) => /setInterval\(/.test(readFileSync(path.join(root, file), 'utf8')) && /updates\./.test(readFileSync(path.join(root, file), 'utf8')))
  assert.deepEqual(timers, [], 'no timer checks or installs updates')
})
