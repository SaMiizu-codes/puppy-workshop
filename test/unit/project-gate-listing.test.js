// ProjectGate.listFolder: browsing folder by folder in disposable projects.
// Names only (no file is ever opened), kept-private entries marked, paging,
// and the same path, link and swap rules as reading files.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { ProjectGate } from '../../src/main/project-gate/project-gate.js'
import { Blocked } from '../../src/main/project-gate/refusals.js'
import { withUnlistableFolder } from '../helpers/system.js'
import { disposableProject, leaksIn, OUTSIDE_CANARY, spyFs } from '../helpers/disposable-project.js'

let place
beforeEach(() => {
  place = disposableProject()
})
afterEach(() => place.cleanup())

const openGate = (options = {}) => ProjectGate.open({ root: place.project, label: 'Cookie Jar', ...options })
const shape = (listing) => listing.entries.map((entry) => [entry.path, entry.kind, entry.kept?.code ?? null])

test('the project folder lists folders first, then files, by name (numbers in number order)', async () => {
  place.put('docs/guide.md', 'hi\n')
  place.put('file10.txt', '10\n')
  place.put('file2.txt', '2\n')
  place.put('Zebra.md', 'z\n')
  const listing = await (await openGate()).listFolder('')
  assert.equal(listing.ok, true)
  assert.deepEqual(shape(listing), [
    ['docs', 'folder', null],
    ['src', 'folder', null],
    ['file2.txt', 'file', null],
    ['file10.txt', 'file', null],
    ['README.md', 'file', null],
    ['Zebra.md', 'file', null],
  ])
  assert.deepEqual([listing.total, listing.more, listing.truncated], [6, false, false])
  assert.ok(Object.isFrozen(listing) && Object.isFrozen(listing.entries) && Object.isFrozen(listing.entries[0]))
  assert.deepEqual(leaksIn(listing, place), [])
})

test('subfolders list with project-relative paths', async () => {
  place.put('src/components/Button.jsx', 'x\n')
  const listing = await (await openGate()).listFolder('src')
  assert.deepEqual(shape(listing), [['src/components', 'folder', null], ['src/App.jsx', 'file', null]])
  assert.deepEqual(shape(await (await openGate()).listFolder('src/components')), [['src/components/Button.jsx', 'file', null]])
})

test('every name is listed for Alex (privacy is a separate question); links and odd names are kept, with a reason', async () => {
  for (const name of ['.env', '.env.example', 'server.pem', 'credentials.json', '.git/HEAD', 'node_modules/x/index.js', '.code_puppy/x', 'secrets/a.txt']) {
    place.put(name, `${OUTSIDE_CANARY}\n`)
  }
  place.put('.g\u0456t/config', 'lookalike\n')
  place.put('evil\u202egpj.exe', 'rtl\n')
  symlinkSync(place.outside, place.at('linked'), 'junction')
  const listing = await (await openGate()).listFolder('')
  const kept = Object.fromEntries(listing.entries.map((entry) => [entry.name, entry.kept?.code ?? 'shown']))
  assert.deepEqual(kept, {
    '.code_puppy': 'shown',
    '.git': 'shown',
    '.g\u0456t': Blocked.LOOKALIKE_NAME,
    linked: Blocked.LINK,
    node_modules: 'shown',
    secrets: 'shown',
    src: 'shown',
    '.env': 'shown',
    '.env.example': 'shown',
    'credentials.json': 'shown',
    'evil\u202egpj.exe': Blocked.LOOKALIKE_NAME,
    'README.md': 'shown',
    'server.pem': 'shown',
  })
  const link = listing.entries.find((entry) => entry.name === 'linked')
  assert.equal(link.kind, 'link')
  assert.match(link.kept.reason, /link/)
  const rtl = listing.entries.find((entry) => entry.name.startsWith('evil'))
  assert.equal(rtl.label, 'evil\u25afgpj.exe', 'the shown label has the hidden character made visible')
  assert.deepEqual(leaksIn(listing, place), [])
})

test('listing never opens a file, not even inside private folders', async () => {
  place.put('.git/HEAD', 'ref\n')
  place.put('node_modules/a/index.js', 'x\n')
  const spy = spyFs()
  const gate = await openGate({ fs: spy.fs })
  spy.calls.length = 0
  for (const folder of ['', 'src', '.git', 'node_modules/a']) assert.equal((await gate.listFolder(folder)).ok, true, folder)
  assert.equal(spy.calls.filter((call) => call.op === 'open').length, 0, 'no file opened')
  assert.deepEqual(spy.calls.filter((call) => call.op === 'opendir').length, 4)
  assert.equal((await gate.listFolder('NODE_MODULES')).code, Blocked.NOT_REAL_NAME, 'exact names only, as for files')
})

test('the same path rules as files: traversal, junctions, short names, wrong case, ADS, devices', async () => {
  symlinkSync(place.outside, place.at('linked'), 'junction')
  const gate = await openGate()
  const cases = {
    '..': Blocked.INVALID_PATH,
    "../Biscuit's Project-evil": Blocked.INVALID_PATH,
    'src/..': Blocked.INVALID_PATH,
    'C:\\Windows': Blocked.INVALID_PATH,
    '\\\\server\\share': Blocked.INVALID_PATH,
    'src:stream': Blocked.INVALID_PATH,
    'src.': Blocked.INVALID_PATH,
    'NUL': Blocked.DEVICE_NAME,
    linked: Blocked.LINK,
    'linked/src': Blocked.LINK,
    SRC: Blocked.NOT_REAL_NAME,
    'README.md': Blocked.NOT_A_FOLDER,
    missing: Blocked.NOT_FOUND,
  }
  for (const [folder, code] of Object.entries(cases)) {
    const result = await gate.listFolder(folder)
    assert.equal(result.code, code, folder)
    assert.deepEqual(leaksIn(result.reason, place), [], `${folder}: the reason gives nothing away (the path is just what was asked for)`)
  }
  assert.equal((await gate.listFolder('missing')).reason, 'That folder is not in the project any more.')
  await assert.rejects(gate.listFolder('', { offset: -1 }), TypeError)
  await assert.rejects(gate.listFolder('', { offset: 1.5 }), TypeError)
})

test('big folders come a page at a time; very big ones are cut off at a limit', async () => {
  mkdirSync(place.at('many'))
  for (let index = 1; index <= 25; index += 1) writeFileSync(place.at(`many/note-${index}.txt`), `${index}\n`)
  const gate = await openGate({ limits: { listPage: 10, maxListed: 22 } })
  const first = await gate.listFolder('many')
  assert.deepEqual([first.entries.length, first.total, first.more, first.truncated], [10, 22, true, true])
  const second = await gate.listFolder('many', { offset: 10 })
  const third = await gate.listFolder('many', { offset: 20 })
  assert.deepEqual([second.entries.length, third.entries.length, third.more], [10, 2, false])
  const names = [...first.entries, ...second.entries, ...third.entries].map((entry) => entry.name)
  assert.equal(new Set(names).size, 22, 'no entry twice')
  assert.deepEqual((await gate.listFolder('many', { offset: 99 })).entries, [])
})

test('a folder swapped for a junction while it is being listed is caught, and its names dropped', async () => {
  const spy = spyFs({
    beforeList: () => {
      renameSync(place.at('src'), place.at('src-real'))
      symlinkSync(`${place.outside}\\src`, place.at('src'), 'junction')
    },
  })
  const result = await (await openGate({ fs: spy.fs })).listFolder('src')
  assert.equal(result.code, Blocked.CHANGED)
  assert.ok(!('entries' in result))
})

test('a folder removed or replaced between looks is reported plainly', async () => {
  const gate = await openGate()
  assert.equal((await gate.listFolder('src')).ok, true)
  rmSync(place.at('src'), { recursive: true })
  assert.equal((await gate.listFolder('src')).code, Blocked.NOT_FOUND)
  writeFileSync(place.at('src'), 'now a file\n')
  assert.equal((await gate.listFolder('src')).code, Blocked.NOT_A_FOLDER)
})

test('a folder Windows won\u2019t let us list gives a plain "not allowed" reason', async () => {
  mkdirSync(place.at('locked'))
  await withUnlistableFolder(place.at('locked'), async () => {
    const result = await (await openGate()).listFolder('locked')
    assert.equal(result.code, Blocked.NO_ACCESS)
    assert.deepEqual(leaksIn(result, place), [])
  })
})

test('the project folder moved away after opening is noticed', async () => {
  const gate = await openGate()
  renameSync(place.project, `${place.project}-moved`)
  mkdirSync(place.project)
  assert.equal((await gate.listFolder('')).code, Blocked.PROJECT_CHANGED)
})
