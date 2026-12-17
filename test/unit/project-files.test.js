// The Files tab's folder listings (main process): every project, every
// listing through ProjectGate. Disposable projects and a throwaway project list only.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { renameSync, symlinkSync } from 'node:fs'
import path from 'node:path'
import { ProjectFiles, ProjectFilesError } from '../../src/main/project-files.js'
import { ProjectStore } from '../../src/main/project-store.js'
import { Blocked } from '../../src/main/project-gate/refusals.js'
import { disposableProject } from '../helpers/disposable-project.js'

let place
let store
let files

const listFile = () => path.join(place.scratch, 'projects.json')
const PROJECT = () => ({ id: 'cookie', name: "Biscuit's Cookie Jar", path: place.project, color: 'peach', icon: 'paw' })

beforeEach(() => {
  place = disposableProject()
  store = new ProjectStore({ file: listFile(), defaults: [PROJECT()] })
  files = new ProjectFiles({ projects: store })
})
afterEach(() => place.cleanup())

test('every project can be browsed straight away; no switch, no question', async () => {
  assert.equal((await files.list('cookie', '', 0)).ok, true)
  await assert.rejects(files.list('nope', '', 0), (error) => error instanceof ProjectFilesError && /isn\u2019t on your shelf/.test(error.message))
})

test('listings show every name as it is, dot-files and tools\u2019 folders included, with no Workshop privacy marks', async () => {
  place.put('.env', 'TOKEN=1\n')
  place.put('.git/config', '[core]\n')
  const top = await files.list('cookie', '', 0)
  const names = top.entries.map((entry) => entry.name)
  for (const name of ['.env', '.git', 'README.md', 'src']) assert.ok(names.includes(name), name)
  assert.ok(top.entries.every((entry) => !('private' in entry)))
  assert.equal((await files.list('cookie', '.git', 0)).ok, true, 'and .git can be looked inside')
})

test('folder trouble also says whether trying again could help', async () => {
  assert.deepEqual(await files.list('cookie', 'gone', 0).then((r) => [r.code, r.canRetry]), [Blocked.NOT_FOUND, true])
  assert.deepEqual(await files.list('cookie', 'README.md', 0).then((r) => [r.code, r.canRetry]), [Blocked.NOT_A_FOLDER, false])
  assert.equal('canRetry' in (await files.list('cookie', '', 0)), false, 'only refusals carry it')
})

test('a project folder that can\u2019t be guarded gives a friendly error, and is tried afresh next time', async () => {
  const outsideStore = new ProjectStore({ file: path.join(place.scratch, 'other.json'), defaults: [{ ...PROJECT(), path: path.join(place.scratch, 'nope') }] })
  const other = new ProjectFiles({ projects: outsideStore })
  await assert.rejects(other.list('cookie', '', 0), (error) => error instanceof ProjectFilesError && /could not be opened/.test(error.message))
  place.put('../nope/hello.txt', 'hi\n') // the folder turns up
  assert.equal((await other.list('cookie', '', 0)).ok, true)
})

test('a project folder replaced after browsing started is noticed, then looked at afresh (with all checks)', async () => {
  assert.equal((await files.list('cookie', '', 0)).ok, true)
  renameSync(place.project, `${place.project}-moved`)
  symlinkSync(place.outside, place.project, 'junction')
  assert.equal((await files.list('cookie', '', 0)).code, Blocked.PROJECT_CHANGED)
  const afresh = await files.list('cookie', '', 0)
  assert.equal(afresh.ok, true, 'a fresh gate on the folder now at that spot')
  assert.ok(afresh.entries.every((entry) => entry.kept === null || entry.kind !== 'link'))
})

test('project names that can\u2019t go in labels still browse fine', async () => {
  const odd = new ProjectStore({ file: path.join(place.scratch, 'odd.json'), defaults: [{ ...PROJECT(), name: 'What? Cookies.' }] })
  assert.equal((await new ProjectFiles({ projects: odd }).list('cookie', '', 0)).ok, true)
})
