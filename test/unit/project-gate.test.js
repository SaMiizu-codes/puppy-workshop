// ProjectGate against real files in disposable projects (temp folders,
// removed afterwards): reading for the Workshop's editor, Windows path tricks,
// links, limits and project-folder checks.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { linkSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_LIMITS, ProjectGate, ProjectGateError } from '../../src/main/project-gate/project-gate.js'
import { Blocked } from '../../src/main/project-gate/refusals.js'
import { APP_TEXT, disposableProject, leaksIn, shortNameOf } from '../helpers/disposable-project.js'

const MAX = 256 * 1024

let place
beforeEach(() => {
  place = disposableProject()
})
afterEach(() => place.cleanup())

const openGate = (options = {}) => ProjectGate.open({ root: place.project, label: 'Cookie Jar', ...options })
const read = (gate, relativePath, max = MAX) => gate.readBytes(relativePath, max)
const codeOf = async (gate, relativePath, max) => (await read(gate, relativePath, max)).code ?? 'ok'
const textOf = (result) => Buffer.from(result.bytes).toString('utf8')

test('a file comes back as its exact bytes, with no full paths anywhere', async () => {
  const result = await read(await openGate(), 'src/App.jsx')
  assert.equal(result.ok, true)
  assert.equal(textOf(result), APP_TEXT)
  assert.deepEqual(leaksIn({ ...result, bytes: undefined }, place), [])
})

test('works when the project folder is given by a Windows short name (a temp folder can be named like USERNA~1)', async () => {
  assert.equal(await codeOf(await openGate(), 'README.md'), 'ok')
})

test('stepping out to a look-alike sibling folder is refused before anything is read', async () => {
  const gate = await openGate()
  for (const sneaky of ["../Biscuit's Project-evil/hidden.txt", "src/../../Biscuit's Project-evil/hidden.txt"]) {
    const result = await read(gate, sneaky)
    assert.equal(result.code, Blocked.INVALID_PATH)
    assert.deepEqual(leaksIn(result, place), [])
  }
})

test('only exact real names: different capitals and 8.3 short names are refused', async () => {
  place.put('Long Folder Name/notes.txt', 'notes\n')
  const gate = await openGate()
  assert.equal(await codeOf(gate, 'SRC/app.jsx'), Blocked.NOT_REAL_NAME)
  assert.equal(await codeOf(gate, 'src/APP.JSX'), Blocked.NOT_REAL_NAME)
  assert.equal(await codeOf(gate, 'Long Folder Name/notes.txt'), 'ok')
  const short = shortNameOf(place.at('Long Folder Name'))
  if (short) assert.equal(await codeOf(gate, `${short}/notes.txt`), Blocked.NOT_REAL_NAME, short)
})

test('junctions are never followed, whether they lead outside or stay inside', async () => {
  symlinkSync(place.outside, place.at('linked'), 'junction')
  symlinkSync(place.at('src'), place.at('src-alias'), 'junction')
  const gate = await openGate()
  const outside = await read(gate, 'linked/hidden.txt')
  assert.equal(outside.code, Blocked.LINK)
  assert.deepEqual(leaksIn(outside, place), [])
  assert.equal(await codeOf(gate, 'src-alias/App.jsx'), Blocked.LINK)
})

test('file symlinks are never followed (skipped when Windows does not allow creating them)', async (t) => {
  try {
    symlinkSync(path.join(place.outside, 'hidden.txt'), place.at('innocent.txt'), 'file')
  } catch (error) {
    if (error.code === 'EPERM') return t.skip('creating symlinks needs Developer Mode or admin here')
    throw error
  }
  const result = await read(await openGate(), 'innocent.txt')
  assert.equal(result.code, Blocked.LINK)
  assert.deepEqual(leaksIn(result, place), [])
})

test('hard links are refused in both directions', async () => {
  linkSync(path.join(place.outside, 'hidden.txt'), place.at('innocent.txt'))
  linkSync(place.at('README.md'), path.join(place.outside, 'copy-of-readme.md'))
  const gate = await openGate()
  const sneaky = await read(gate, 'innocent.txt')
  assert.equal(sneaky.code, Blocked.HARD_LINK)
  assert.deepEqual(leaksIn(sneaky, place), [])
  assert.equal(await codeOf(gate, 'README.md'), Blocked.HARD_LINK, 'it also has a name outside the project')
})

test('alternate data streams are refused, and reading a file never includes them', async () => {
  writeFileSync(`${place.at('README.md')}:hidden`, 'HIDDEN-STREAM-TEXT')
  const gate = await openGate()
  assert.equal(await codeOf(gate, 'README.md:hidden'), Blocked.INVALID_PATH)
  assert.equal(await codeOf(gate, 'README.md::$DATA'), Blocked.INVALID_PATH)
  const plain = await read(gate, 'README.md')
  assert.equal(textOf(plain), '# Cookie Jar\n')
})

test('files like .env open in the editor like any other (no Workshop privacy rules)', async () => {
  place.put('.env', 'API_KEY=not-real\n')
  assert.equal(textOf(await read(await openGate(), '.env')), 'API_KEY=not-real\n')
})

test('folders, missing files and device names are refused with plain reasons', async () => {
  const gate = await openGate()
  assert.equal(await codeOf(gate, 'src'), Blocked.NOT_A_FILE)
  assert.equal(await codeOf(gate, 'src/missing.js'), Blocked.NOT_FOUND)
  assert.equal(await codeOf(gate, 'src/App.jsx/inside'), Blocked.NOT_FOUND)
  assert.equal(await codeOf(gate, 'NUL'), Blocked.DEVICE_NAME)
  assert.equal(await codeOf(gate, 'src/CON.js'), Blocked.DEVICE_NAME)
  const missing = await read(gate, 'src/missing.js')
  assert.equal(missing.reason, 'There is no file with that name in this project.')
  assert.deepEqual(leaksIn(missing, place), [])
})

test('size limit: checked through the handle before reading', async () => {
  place.put('exact.txt', 'a'.repeat(100))
  place.put('over.txt', 'a'.repeat(101))
  const gate = await openGate()
  assert.equal(await codeOf(gate, 'exact.txt', 100), 'ok')
  assert.equal(await codeOf(gate, 'over.txt', 100), Blocked.TOO_BIG)
  assert.equal(DEFAULT_LIMITS.listPage, 200)
})

test('project folders that cannot be guarded are refused, without showing the path', async () => {
  const nested = (...parts) => {
    const folder = path.join(place.scratch, ...parts)
    mkdirSync(folder, { recursive: true })
    return folder
  }
  const refusedRoots = {
    'a network path': '\\\\localhost\\C$\\Users',
    'a long-path prefix': `\\\\?\\${place.project}`,
    'a device path': `\\\\.\\${place.project}`,
    'a relative path': 'src',
    'a whole drive': path.parse(place.project).root,
    'the user folder': os.homedir(),
    'inside .code_puppy': nested('.code_puppy', 'proj'),
    'inside .git': nested('repo', '.git'),
    'a missing folder': path.join(place.scratch, 'nope'),
    'a file': place.at('README.md'),
    'not text at all': 42,
  }
  for (const [what, root] of Object.entries(refusedRoots)) {
    const error = await ProjectGate.open({ root, label: 'Cookie Jar' }).catch((caught) => caught)
    assert.ok(error instanceof ProjectGateError, what)
    assert.equal(error.code, Blocked.BAD_PROJECT, what)
    assert.deepEqual(leaksIn(error.message, place), [], what)
  }
  for (const label of ['a/b', 'C:', 'NUL', 'name.', '', null]) {
    await assert.rejects(openGate({ label }), ProjectGateError, String(label))
  }
  assert.throws(() => new ProjectGate(), TypeError, 'only ProjectGate.open() makes a gate')
})

test('a project folder replaced after opening (here by a junction elsewhere) is noticed', async () => {
  const gate = await openGate()
  renameSync(place.project, `${place.project}-moved`)
  symlinkSync(place.outside, place.project, 'junction')
  const result = await read(gate, 'src/App.jsx')
  assert.equal(result.code, Blocked.PROJECT_CHANGED)
  assert.deepEqual(leaksIn(result, place), [])
})

test('a project folder that is itself a junction is guarded at its real location', async () => {
  const realFolder = mkdtempSync(path.join(place.scratch, 'real-'))
  writeFileSync(path.join(realFolder, 'hello.txt'), 'hi\n')
  const pointer = path.join(place.scratch, 'pointer')
  symlinkSync(realFolder, pointer, 'junction')
  const gate = await ProjectGate.open({ root: pointer, label: 'Pointer' })
  assert.equal(textOf(await read(gate, 'hello.txt')), 'hi\n')
  rmSync(pointer)
  symlinkSync(place.outside, pointer, 'junction') // re-aimed afterwards: the gate stays on the real folder
  assert.equal(textOf(await read(gate, 'hello.txt')), 'hi\n')
  assert.equal(await codeOf(gate, 'hidden.txt'), Blocked.NOT_FOUND)
})
