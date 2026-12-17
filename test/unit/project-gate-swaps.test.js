// ProjectGate vs. files swapped or changed while it works (disposable
// projects only). The swaps are made by a stand-in for the file functions
// that runs real file operations at the worst possible moment. Reads go
// through readBytes(), the path the Workshop's editor uses.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, closeSync, openSync, readFileSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { ProjectGate, READ_FLAGS } from '../../src/main/project-gate/project-gate.js'
import { Blocked } from '../../src/main/project-gate/refusals.js'
import { APP_TEXT, disposableProject, handleWith, leaksIn, outcomeOf, spyFs } from '../helpers/disposable-project.js'

const EVIL = 'EVIL-REPLACEMENT-TEXT'
const MAX = 256 * 1024

let place
beforeEach(() => {
  place = disposableProject()
})
afterEach(() => place.cleanup())

const gateWith = (spy) => ProjectGate.open({ root: place.project, label: 'Cookie Jar', fs: spy.fs })
const read = async (spy, relative) => (await gateWith(spy)).readBytes(relative, MAX)
const textOf = (result) => (result.ok ? Buffer.from(result.bytes).toString('utf8') : null)

test('every open is read-only and exclusive (Windows share mode 0)', async () => {
  const spy = spyFs()
  const gate = await gateWith(spy)
  await gate.readBytes('src/App.jsx', MAX)
  await gate.readBytes('README.md', MAX)
  const opens = spy.calls.filter((call) => call.op === 'open')
  assert.equal(opens.length, 2)
  for (const { flags } of opens) {
    assert.equal(flags, READ_FLAGS)
    assert.equal(flags & 3, 0, 'O_RDONLY: never opened for writing')
    assert.equal(flags & 0x10000000, 0x10000000, 'UV_FS_O_EXLOCK')
  }
})

test('a file swapped for another one just before opening is caught: nothing is read', async () => {
  const target = place.at('src/App.jsx')
  const spy = spyFs({
    beforeOpen: () => {
      writeFileSync(place.at('src/evil.jsx'), EVIL)
      renameSync(place.at('src/evil.jsx'), target)
    },
  })
  const result = await read(spy, 'src/App.jsx')
  assert.equal(readFileSync(target, 'utf8'), EVIL, 'the swap really happened')
  assert.equal(result.code, Blocked.CHANGED)
  assert.deepEqual(leaksIn(result, place, [EVIL]), [])
})

test('a folder swapped for a junction leading outside just before opening is caught', async () => {
  const spy = spyFs({
    beforeOpen: () => {
      renameSync(place.at('src'), place.at('src-real'))
      symlinkSync(`${place.outside}\\src`, place.at('src'), 'junction')
    },
  })
  const result = await read(spy, 'src/App.jsx')
  assert.equal(result.code, Blocked.CHANGED)
  assert.deepEqual(leaksIn(result, place), [], 'the outside file\u2019s text never comes back')
})

test('while it is being read, the file cannot be written, appended, renamed, replaced or deleted', async () => {
  const target = place.at('src/App.jsx')
  const attempts = {}
  const spy = spyFs({
    wrapHandle: (handle) =>
      handleWith(handle, {
        read: (...args) => {
          if (!attempts.write) {
            attempts.write = outcomeOf(() => writeFileSync(target, EVIL))
            attempts.append = outcomeOf(() => appendFileSync(target, EVIL))
            attempts.rename = outcomeOf(() => renameSync(target, `${target}.moved`))
            writeFileSync(place.at('src/evil.jsx'), EVIL)
            attempts.replace = outcomeOf(() => renameSync(place.at('src/evil.jsx'), target))
            attempts.delete = outcomeOf(() => unlinkSync(target))
            attempts.readElsewhere = outcomeOf(() => readFileSync(target))
          }
          return handle.read(...args)
        },
      }),
  })
  const result = await read(spy, 'src/App.jsx')
  for (const [what, outcome] of Object.entries(attempts)) assert.notEqual(outcome, 'ok', `${what} should have been refused by Windows`)
  assert.equal(textOf(result), APP_TEXT)
  assert.equal(readFileSync(target, 'utf8'), APP_TEXT, 'the file itself is untouched too')
})

test('a folder on the path renamed during the read: either Windows refuses or the gate notices', async () => {
  let renamed
  const spy = spyFs({
    wrapHandle: (handle) =>
      handleWith(handle, {
        read: (...args) => {
          renamed ??= outcomeOf(() => renameSync(place.at('src'), place.at('src-moved')))
          return handle.read(...args)
        },
      }),
  })
  const result = await read(spy, 'src/App.jsx')
  if (renamed === 'ok') assert.equal(result.code, Blocked.CHANGED)
  else assert.equal(textOf(result), APP_TEXT)
})

test('a change reported through the handle during the read is caught (for drives where the lock is not enough)', async () => {
  let stats = 0
  const spy = spyFs({
    wrapHandle: (handle) =>
      handleWith(handle, {
        stat: async (options) => {
          const real = await handle.stat(options)
          stats += 1
          return stats === 2 ? Object.create(real, { mtimeNs: { value: real.mtimeNs + 1n } }) : real
        },
      }),
  })
  const result = await read(spy, 'src/App.jsx')
  assert.equal(result.code, Blocked.CHANGED)
  assert.ok(!('bytes' in result), 'nothing kept')
})

test('a file that gives fewer bytes than its size said is caught', async () => {
  const spy = spyFs({
    wrapHandle: (handle) => handleWith(handle, { read: async (buffer, offset) => ({ bytesRead: 0, buffer, offset }) }),
  })
  assert.equal((await read(spy, 'src/App.jsx')).code, Blocked.CHANGED)
})

test('a file another program has open is reported as in use (after a few short retries)', async () => {
  const fd = openSync(place.at('src/App.jsx'), 'r')
  try {
    const result = await read(spyFs(), 'src/App.jsx')
    assert.equal(result.code, Blocked.IN_USE)
    assert.match(result.reason, /Another program has this file open/)
  } finally {
    closeSync(fd)
  }
  assert.equal((await read(spyFs(), 'src/App.jsx')).ok, true, 'fine once it is closed')
})
