// The provider service: what Code Puppy says is connected (from its own forms and commands), which models are
// ready, and the folder for new projects. A fake engine stands in for Code Puppy.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ProviderService } from '../../src/main/providers/service.js'
import { ensureProjectsFolder, sameFolder, suggestedProjectsFolder } from '../../src/main/projects-folder.js'
import { NEW_PROFILE, ProfileStore } from '../../src/main/profile-store.js'

const row = (key, value) => ({ key, label: `${key} · default`, value })

function fakes({ accounts = [], keys = [], claude = 'Not signed in (sign-in would be kept in a file). Run /login claude-code.', models = ['openai-codex:gpt-6', 'claude-code:claude-x'], current = 'openai-codex:gpt-6' } = {}) {
  const engine = new EventEmitter()
  const asked = []
  engine.accountsForm = async () => ({ fields: [...accounts.map(([k, v]) => row(k, v)), row('add', '')] })
  engine.keysForm = async () => ({ fields: [...keys.map((k) => row(k, '')), row('add', '')] })
  engine.defaultSessionId = async () => 'default'
  engine.command = async (id, text) => (asked.push(text), { notice: { text: claude, level: 'info' } })
  const puppy = {
    modelChoices: async () => ({ models: models.map((value) => ({ value, name: value })), current, global: true }),
    applied: [],
    applySetting: async (session, setting, value) => (puppy.applied.push([session, setting, value]), { said: `Switched to ${value}` }),
  }
  const flow = Object.assign(new EventEmitter(), { view: { active: false, finished: false }, started: [], start(plan) { this.started.push(plan); return { active: true } } })
  const service = new ProviderService({ engine, puppy, flow, guided: null })
  return { engine, puppy, flow, service, asked }
}

test('a brand-new Code Puppy: its default ChatGPT model is listed, but nothing is connected, so nothing is ready', async () => {
  const { service } = fakes()
  const { connections, choices } = await service.overview()
  assert.deepEqual([connections.accounts, connections.keys, connections.claude], [[], [], 'signed-out'])
  assert.deepEqual(choices.models.map((m) => [m.value, m.state]), [['openai-codex:gpt-6', 'needs-sign-in'], ['claude-code:claude-x', 'needs-sign-in']])
})

test('connected accounts make their models ready, Claude is read from its own status, and key names are listed without values', async () => {
  const { service, asked } = fakes({ accounts: [['openai-codex', 'signed in']], keys: ['ANTHROPIC_MAIN'], claude: 'Signed in to Claude Code; tokens are kept in the OS keyring.' })
  const { connections, choices } = await service.overview()
  assert.deepEqual(connections.accounts.map((a) => [a.login, a.signedIn]), [['openai-codex', true]])
  assert.deepEqual(connections.keys, ['ANTHROPIC_MAIN'])
  assert.equal(connections.claude, 'signed-in')
  assert.deepEqual(choices.models.map((m) => m.state), ['ready', 'ready'])
  assert.deepEqual(asked, ['/claude_code status'])
  await service.overview()
  assert.equal(asked.length, 1, 'the status is remembered for a moment')
  assert.equal(await service.claudeState(true), 'signed-in')
  assert.equal(asked.length, 2)
})

test('isConnected: what a guided sign-in waits for', async () => {
  const none = fakes()
  assert.equal(await none.service.isConnected('claude'), false)
  assert.equal(await none.service.isConnected('openrouter'), false)
  assert.equal(await none.service.isConnected('nothing-like-it'), false)
  const some = fakes({ accounts: [['openrouter', 'signed in']], claude: 'Signed in to Claude Code; tokens are kept in a file.' })
  assert.equal(await some.service.isConnected('claude'), true)
  assert.equal(await some.service.isConnected('openrouter'), true)
})

test('when Code Puppy can\u2019t answer, things are unknown rather than invented', async () => {
  const { service, engine } = fakes()
  engine.accountsForm = async () => { throw new Error('down') }
  engine.keysForm = async () => { throw new Error('down') }
  engine.command = async () => { throw new Error('down') }
  const { connections } = await service.overview()
  assert.deepEqual([connections.accounts, connections.keys, connections.claude], [[], [], 'unknown'])
})

test('a sign-in only starts for an account Code Puppy itself lists, and only in its own words', async () => {
  const { service, flow } = fakes({ accounts: [['anthropic@work', 'signed in']] })
  await service.connect('manage-account', { account: 'anthropic@work' })
  assert.deepEqual(flow.started[0].key, 'anthropic@work')
  await assert.rejects(() => service.connect('manage-account', { account: 'anthropic@ghost' }), /isn.t in Code Puppy/)
  await service.connect('chatgpt')
  assert.equal(flow.started.at(-1).command, 'login')
})

test('the default model is Code Puppy\u2019s own /model, switched only when asked', async () => {
  const { service, puppy } = fakes()
  assert.deepEqual(puppy.applied, [])
  assert.match((await service.setDefaultModel('openai-codex:gpt-6')).said, /Switched/)
  assert.deepEqual(puppy.applied, [[null, 'model', 'openai-codex:gpt-6']])
  await assert.rejects(() => service.setDefaultModel(''), /Pick a model/)
})

test('"providers changed" is sent (once) when Code Puppy says its settings changed or a sign-in finished', async () => {
  const { service, engine, flow } = fakes()
  let changes = 0
  service.on('providers-changed', () => (changes += 1))
  engine.emit('event', { type: 'settings-changed' })
  engine.emit('event', { type: 'settings-changed' })
  flow.emit('finished', { kind: 'chatgpt', ok: true })
  flow.emit('finished', { kind: 'chatgpt', ok: false })
  await new Promise((resolve) => setTimeout(resolve, 400))
  assert.equal(changes, 1)
})

// ---------- the default projects folder ----------

test('the suggested folder is in Documents, named for the Workshop, safe as a folder name', () => {
  assert.equal(suggestedProjectsFolder({ documents: 'C:\\Docs', workshopName: 'Puppy Workshop' }), path.join('C:\\Docs', 'Puppy Workshop Projects'))
  assert.equal(suggestedProjectsFolder({ documents: 'C:\\Docs', workshopName: 'Bad:Name?* ..' }), path.join('C:\\Docs', 'BadName Projects'))
  assert.equal(suggestedProjectsFolder({ documents: 'C:\\Docs', workshopName: '???' }), path.join('C:\\Docs', 'Workshop Projects'))
  assert.equal(sameFolder('C:\\Docs\\X', 'c:\\docs\\x\\'), true)
  assert.equal(sameFolder('C:\\Docs\\X', 'C:\\Docs\\Y'), false)
})

test('the folder is made when it is new, and a drive, a relative path or a file is refused', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'projects-folder-'))
  try {
    const target = path.join(root, 'Deep', 'Puppy Projects')
    assert.equal(ensureProjectsFolder(target), target)
    assert.ok(statSync(target).isDirectory())
    assert.equal(ensureProjectsFolder(target), target, 'already there: fine')
    assert.throws(() => ensureProjectsFolder('relative\\folder'), /on this computer/)
    assert.throws(() => ensureProjectsFolder(path.parse(root).root), /not the whole drive/)
    const file = path.join(root, 'a-file.txt')
    writeFileSync(file, 'x')
    assert.throws(() => ensureProjectsFolder(file), /couldn.t use that folder/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('the profile remembers the projects folder, drops one that is not a full path, and an old profile has none', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'profile-folder-'))
  try {
    const store = new ProfileStore({ dataDir: dir })
    assert.equal(store.get().projectsFolder, null)
    assert.equal(NEW_PROFILE.projectsFolder, null)
    assert.equal(store.update({ projectsFolder: 'C:\\Docs\\Mine' }).projectsFolder, 'C:\\Docs\\Mine')
    assert.equal(new ProfileStore({ dataDir: dir }).get().projectsFolder, 'C:\\Docs\\Mine', 'kept across a restart')
    assert.equal(store.update({ projectsFolder: 'not\\absolute' }).projectsFolder, null)
    assert.equal(store.update({ projectsFolder: 'C:\\Docs\\Mine' }).projectsFolder, 'C:\\Docs\\Mine')
    assert.equal(store.update({ projectsFolder: null }).projectsFolder, null)
    assert.equal(store.update({ workshopName: 'Renamed' }).projectsFolder, null, 'other changes leave it alone')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
