import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { folderKey, ProjectError, ProjectStore } from '../../src/main/project-store.js'
import { DEFAULT_PROJECTS } from '../helpers/default-projects.js'

let root
let file
const quietLog = { warn: () => {} }
const look = { color: 'blue', icon: 'star' }
const openStore = () => new ProjectStore({ file, defaults: DEFAULT_PROJECTS, log: quietLog })

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'workshop-store-'))
  file = path.join(root, 'app-data', 'projects.json')
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

function makeFolder(name, files = {}) {
  const folder = path.join(root, name)
  mkdirSync(folder, { recursive: true })
  for (const [fileName, content] of Object.entries(files)) writeFileSync(path.join(folder, fileName), content)
  return folder
}

const snapshot = (folder) =>
  readdirSync(folder)
    .sort()
    .map((name) => `${name}=${readFileSync(path.join(folder, name), 'utf8')}`)

test('a first run has an empty shelf by default (no personal projects in the app)', () => {
  assert.deepEqual(new ProjectStore({ file, log: quietLog }).list(), [])
})

test('first run with a shelf given: Bakery and Garden are there, pointing at the agreed folders', () => {
  const projects = openStore().list()
  assert.deepEqual(
    projects.map(({ id, path: folder, color, icon }) => [id, folder, color, icon]),
    [
      ['bakery', 'C:\\Users\\Example\\Documents\\Bakery', 'peach', 'chef'],
      ['garden', 'C:\\Projects\\garden', 'mint', 'bloom'],
    ],
  )
  assert.ok(existsSync(file), 'the list is saved in the app data folder')
})

test('the saved list survives a restart', () => {
  openStore().addExisting({ name: 'Orchard', folder: makeFolder('orchard'), ...look })
  assert.deepEqual(openStore().list().map((p) => p.name), ['Bakery', 'Garden', 'Orchard'])
})

test('adding an existing project never changes what is inside it', () => {
  const folder = makeFolder('recipes', { 'notes.txt': 'keep me', 'app.js': 'console.log(1)' })
  const before = snapshot(folder)
  const project = openStore().addExisting({ name: '  My   Recipes ', folder, ...look })
  assert.equal(project.name, 'My Recipes')
  assert.equal(project.found, true)
  assert.deepEqual(snapshot(folder), before)
})

test('the same folder cannot be added twice, however it is spelled', () => {
  const store = openStore()
  const folder = makeFolder('twice')
  store.addExisting({ name: 'Once', folder, ...look })
  assert.throws(
    () => store.addExisting({ name: 'Again', folder: `${folder.toUpperCase()}\\`, ...look }),
    /already on your shelf as “Once”/,
  )
  assert.throws(
    () => store.addExisting({ name: 'Bakery 2', folder: DEFAULT_PROJECTS[0].path.toLowerCase(), ...look }),
    (error) => error instanceof ProjectError,
  )
})

test('two projects cannot share a name (ignoring capital letters)', () => {
  assert.throws(
    () => openStore().addExisting({ name: 'bakery', folder: makeFolder('other'), ...look }),
    /already have a project called “Bakery”/,
  )
})

test('creating a project makes exactly one new, empty folder', () => {
  const parent = makeFolder('projects')
  const project = openStore().createNew({ name: 'Cookie Jar', parent, ...look })
  assert.equal(project.path, path.join(parent, 'Cookie Jar'))
  assert.deepEqual(readdirSync(parent), ['Cookie Jar'])
  assert.deepEqual(readdirSync(project.path), [])
})

test('planning a project creates nothing', () => {
  const parent = makeFolder('projects')
  const plan = openStore().planNew({ name: 'Later', parent, ...look })
  assert.equal(plan.folder, path.join(parent, 'Later'))
  assert.deepEqual(readdirSync(parent), [])
  assert.equal(openStore().list().length, 2)
})

test('never overwrites a folder that is already there', () => {
  const parent = makeFolder('projects')
  const existing = makeFolder(path.join('projects', 'Taken'), { 'precious.txt': 'do not touch' })
  assert.throws(() => openStore().createNew({ name: 'Taken', parent, ...look }), /nothing gets overwritten/)
  assert.deepEqual(snapshot(existing), ['precious.txt=do not touch'])
})

test('explains folder names Windows would refuse', () => {
  const parent = makeFolder('projects')
  const tryName = (name) => () => openStore().planNew({ name, parent, ...look })
  assert.throws(tryName('a/b'), /can’t use these characters/)
  assert.throws(tryName('what?'), /can’t use these characters/)
  assert.throws(tryName('CON'), /Windows keeps that name/)
  assert.throws(tryName('dots.'), /can’t end with a dot/)
  assert.throws(tryName('   '), /give your project a name/)
  assert.throws(tryName('x'.repeat(41)), /up to 40 characters/)
})

test('needs a real colour, icon and folder', () => {
  const store = openStore()
  const folder = makeFolder('real')
  assert.throws(() => store.addExisting({ name: 'A', folder, color: 'neon', icon: 'star' }), /folder color/)
  assert.throws(() => store.addExisting({ name: 'A', folder, color: 'blue', icon: 'skull' }), /pick an icon/)
  assert.throws(() => store.addExisting({ name: 'A', folder: path.join(root, 'nope'), ...look }), /couldn’t be found/)
  assert.throws(() => store.planNew({ name: 'A', parent: path.join(root, 'nope'), ...look }), /couldn’t be found/)
})

test('an unreadable list is kept to one side, never deleted', () => {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, '{ this is not json')
  const projects = openStore().list()
  assert.equal(projects.length, 2)
  const backups = readdirSync(path.dirname(file)).filter((name) => name.includes('unreadable'))
  assert.equal(backups.length, 1)
  assert.equal(readFileSync(path.join(path.dirname(file), backups[0]), 'utf8'), '{ this is not json')
})

test('folderKey treats case and trailing slashes as the same folder', () => {
  assert.equal(folderKey('C:\\Projects\\Thing\\'), folderKey('c:\\projects\\thing'))
})

test('settings of older Workshops (private items, sharing, chat-only, project map...) are kept in the file, untouched, but hidden', () => {
  const store = openStore()
  const [first] = store.list()
  const saved = JSON.parse(readFileSync(file, 'utf8'))
  const old = { coding: false, trusted: true, projectMap: true, fileBrowsing: false, chatOnly: true, privateItems: ['docs'], fileSharing: true }
  saved.projects[0] = { ...saved.projects[0], ...old }
  writeFileSync(file, JSON.stringify(saved))
  const reopened = openStore()
  const project = reopened.get(first.id)
  for (const field of Object.keys(old)) assert.equal(field in project, false, field)
  assert.equal(project.path, first.path, 'the rest of the project is as it was')
  reopened.addExisting({ name: 'Another', folder: makeFolder('another'), ...look }) // any save rewrites the file
  const kept = JSON.parse(readFileSync(file, 'utf8')).projects[0]
  for (const [field, value] of Object.entries(old)) assert.deepEqual(kept[field], value, `${field} left untouched (nothing is ever lost)`)
})
