// The real Code Puppy engine, disposable profile, offline scripted agent:
// an old Workshop chat (synthetic) is continued in Code Puppy 1.0 through its
// own importer, and the original stays byte-identical. Also checks the
// scripted agent's markdown, thinking and provider-error replies.
//
//   node test/integration/legacy-live.check.js
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Engine } from '../../src/main/engine/engine.js'
import { EnginePuppy } from '../../src/main/engine/engine-puppy.js'
import { engineProfile } from '../../src/main/engine/profile.js'
import { LegacyChats } from '../../src/main/legacy/legacy-chats.js'
import { writeLegacyChat } from '../helpers/legacy-chat.js'

const root = mkdtempSync(path.join(os.tmpdir(), 'workshop-legacy-'))
const dataDir = path.join(root, 'workshop')
const project = path.join(root, 'project')
mkdirSync(project, { recursive: true })
const fixturesDir = fileURLToPath(new URL('../fixtures/engine/', import.meta.url))
const profile = engineProfile({ mode: 'test', dataDir, env: { WORKSHOP_TEST_ENGINE_AGENT: 'scripted' }, fixturesDir })
const { id, files } = writeLegacyChat(dataDir, { project })
const hashes = () => files.map((file) => createHash('sha256').update(readFileSync(file)).digest('hex'))
const before = hashes()

const engine = new Engine({ cwd: project, stateDir: path.join(dataDir, 'engine'), env: profile.env, args: profile.args, autoRestart: false })
const puppy = new EnginePuppy({ engine, folder: project })
const updates = []
puppy.on('update', (update) => updates.push(update))
let failed = false
try {
  await puppy.start()
  assert.equal(puppy.state.status, 'ready', puppy.state.detail)
  const legacy = new LegacyChats({ dataDir })
  assert.equal(legacy.transcript(id).filter((e) => e.role === 'user').length, 2)
  const name = legacy.prepareImport(id, { autosavesDir: path.join(profile.env.XDG_CACHE_HOME, 'code_puppy', 'autosaves'), folder: project, title: 'Old cookie chat' })
  const nativeId = await puppy.importLegacy(name, project)
  console.log('imported as', nativeId)
  const transcript = await puppy.openSession(nativeId)
  const users = transcript.filter((e) => e.role === 'user').map((e) => e.text)
  console.log('imported user messages:', JSON.stringify(users).slice(0, 300))
  assert.ok(users.some((text) => text.includes('How many cookies')), 'the old messages came across')

  const markdown = await puppy.sendMessage('markdown please', { sessionId: nativeId })
  assert.equal(markdown.stopReason, 'end_turn')
  assert.match(updates.filter((u) => u.type === 'text').map((u) => u.text).join(''), /# Cookie report[\s\S]*```python/)
  assert.ok(updates.some((u) => u.type === 'thought' && /Formatting/.test(u.text)), 'thinking streamed')

  const limited = await puppy.sendMessage('hit the rate limit', { sessionId: nativeId })
  console.log('rate limit:', limited.stopReason, limited.failureNotice.slice(0, 200))
  assert.equal(limited.stopReason, 'refusal')
  assert.match(limited.failureNotice, /429|usage limit/i)

  assert.deepEqual(hashes(), before, 'the original files are byte-identical')
  console.log('PASS: legacy import and scripted agent on the real engine')
} catch (error) {
  failed = true
  console.error('FAIL:', error?.stack ?? error)
} finally {
  puppy.dispose()
  await new Promise((resolve) => setTimeout(resolve, 1500))
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
process.exit(failed ? 1 : 0)
