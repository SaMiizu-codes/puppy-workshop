// The real `uv`, installing Code Puppy through the Workshop's update manager
// into a DISPOSABLE uv tool folder (UV_TOOL_DIR / UV_TOOL_BIN_DIR under
// %TEMP%), offline from uv's own cache, then the engine started from that
// copy in a throwaway profile. The real installation is never touched.
//
//   node test/integration/update-live.check.js
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Engine } from '../../src/main/engine/engine.js'
import { findUv, installedCodePuppy } from '../../src/main/engine/installed.js'
import { CodePuppyUpdates, uvRunner } from '../../src/main/engine/updates.js'
import { EngineProcess } from '../../src/main/engine/process.js'
import { MANIFEST } from '../../src/main/engine/compat.js'

const root = mkdtempSync(path.join(os.tmpdir(), 'workshop-uv-'))
const uvEnv = { UV_TOOL_DIR: path.join(root, 'tools'), UV_TOOL_BIN_DIR: path.join(root, 'bin') }
const xdg = Object.fromEntries(['CONFIG', 'DATA', 'CACHE', 'STATE'].map((name) => [`XDG_${name}_HOME`, path.join(root, 'xdg', name.toLowerCase())]))
const project = path.join(root, 'project')
mkdirSync(project, { recursive: true })
const installed = () => installedCodePuppy({ env: { ...process.env, ...uvEnv } })
const real = installedCodePuppy()

const engine = new Engine({
  cwd: project,
  stateDir: path.join(root, 'state'),
  installed,
  makeProcess: (options) => new EngineProcess({ ...options, env: xdg, args: ['-m', 'test'] }),
  autoRestart: false,
})
const offline = uvRunner(findUv(), uvEnv)
const updates = new CodePuppyUpdates({ engine, installed, runUv: (args) => offline([...args, '--offline']), readFeed: async () => ({ releases: {} }), stateDir: root })

let failed = false
try {
  const version = MANIFEST.verified[0].codePuppy
  assert.equal(installed().codePuppy, null, 'the disposable folder starts empty')
  const first = await updates.install(version)
  console.log('install:', first.succeeded, first.version, first.engine, first.output.split('\n').slice(-2).join(' | '))
  assert.equal(first.version, version)
  assert.equal(first.succeeded, true)
  assert.ok(installed().command.startsWith(uvEnv.UV_TOOL_BIN_DIR), 'the engine ran from the disposable copy')
  const again = await updates.install(version)
  assert.equal(again.succeeded, true, 'installing the same version again (--force) works')
  assert.equal(updates.previous, null, 'nothing to go back to: it was the same version')
  assert.deepEqual(installedCodePuppy(), real, 'the real installation is unchanged')
  console.log('PASS: real uv install into a disposable tool folder; engine started from it')
} catch (error) {
  failed = true
  console.error('FAIL:', error?.stack ?? error)
} finally {
  engine.stop()
  await new Promise((resolve) => setTimeout(resolve, 2000))
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
process.exit(failed ? 1 : 0)
