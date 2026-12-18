// Checks the unpacked packaged build (npm run package:dir) WITHOUT installing
// anything: what's inside app.asar, the fuses, and launches of the packaged
// .exe on throwaway %TEMP%\workshop-* data folders only (real Code Puppy, but no
// AI message is ever sent). The real Workshop data folders, the terminal
// puppy.cfg, the plugins folder and the terminal's saved chats are
// fingerprinted before and after and must be unchanged.
// Run with: npm run package:check
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MANIFEST } from '../src/main/engine/compat.js'
import { ENGINE_PROFILE_FOLDER } from '../src/main/engine/profile.js'
import { DEV_FOLDER_NAME, PRODUCT_NAME, SANDBOX_FOLDER, TEST_DATA_VAR } from '../src/main/app-paths.js'
import { TEST_AGENT_VAR } from '../src/main/engine/profile.js'
import { descendantsOf, fingerprintFile, isAlive, listAcpAutosaves, TERMINAL_CONFIG, treeFingerprint } from '../test/helpers/system.js'

const require = createRequire(import.meta.url)
const { listPackage } = require('@electron/asar')
const { getCurrentFuseWire, FuseV1Options } = require('@electron/fuses')

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const UNPACKED = path.join(ROOT, 'release', 'win-unpacked')
// The executable's name comes from the packaging config, so this check works for any flavour.
const EXE_NAME = `${/^\s*executableName:\s*(\S+)/m.exec(readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf8'))[1]}.exe`
const EXE = path.join(UNPACKED, EXE_NAME)
const ASAR = path.join(UNPACKED, 'resources', 'app.asar')
const APPDATA = process.env.APPDATA
const REAL_DIRS = [path.join(APPDATA, PRODUCT_NAME), path.join(APPDATA, DEV_FOLDER_NAME)]
const PLUGINS = path.join(os.homedir(), '.code_puppy', 'plugins')
const log = (message) => console.log(message)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// ---------- baselines (names, sizes and times only; nothing is read or printed) ----------

const baseline = () => ({
  realData: REAL_DIRS.map(treeFingerprint),
  terminalConfig: fingerprintFile(TERMINAL_CONFIG),
  plugins: existsSync(PLUGINS) ? readdirSync(PLUGINS).sort().join(',') : 'absent',
  terminalChats: [...listAcpAutosaves()].sort().join(','),
})

// ---------- 1. what's shipped ----------

// Everything the window needs is bundled into out/, and the engine is Code Puppy itself: no libraries ship.
const ALLOWED = [/^package\.json$/, /^out(\/|$)/]
const FORBIDDEN = [/\.map$/, /(^|\/)test(\/|$)/, /scripted/, /fixtures/, /(^|\/)src\//, /\.env/, /puppy\.cfg/, /node_modules/]

function checkContents() {
  log('== what the installed app contains ==')
  const entries = listPackage(ASAR, { isPack: false }).map((entry) => entry.replace(/\\/g, '/').replace(/^\//, ''))
  const unexpected = entries.filter((entry) => !ALLOWED.some((rule) => rule.test(entry)))
  const forbidden = entries.filter((entry) => FORBIDDEN.some((rule) => rule.test(entry)) && !entry.startsWith('node_modules/'))
  assert.deepEqual(unexpected, [], 'only the built app')
  assert.deepEqual(forbidden, [], 'no tests, fixtures, source, maps, settings or libraries')
  for (const needed of ['out/main/index.js', 'out/preload/index.cjs', 'out/renderer/index.html', 'package.json']) {
    assert.ok(entries.includes(needed), `${needed} is packaged`)
  }
  log(`  app.asar: ${entries.length} entries; out/: ${entries.filter((e) => e.startsWith('out/')).length}; no libraries`)
  const resources = readdirSync(path.join(UNPACKED, 'resources'))
  assert.deepEqual(resources, ['app.asar'], 'no loose app folder next to app.asar')
  log('  resources folder: app.asar only (no tests, no fixtures, no source maps)')
}

// ---------- 2. fuses ----------

const WANTED_FUSES = {
  RunAsNode: false,
  EnableNodeOptionsEnvironmentVariable: false,
  EnableNodeCliInspectArguments: false,
  EnableEmbeddedAsarIntegrityValidation: true,
  OnlyLoadAppFromAsar: true,
  EnableCookieEncryption: true,
  GrantFileProtocolExtraPrivileges: true, // needed to load the window from app.asar (see electron-builder.yml)
}

async function checkFuses() {
  log('== fuses ==')
  const wire = await getCurrentFuseWire(EXE)
  for (const [name, wanted] of Object.entries(WANTED_FUSES)) {
    const on = wire[FuseV1Options[name]] === '1'.charCodeAt(0)
    assert.equal(on, wanted, `${name} should be ${wanted ? 'on' : 'off'}`)
    log(`  ${name}: ${on ? 'on' : 'off'}`)
  }
}

// ---------- 3. launches (throwaway data folders only) ----------

const scratch = mkdtempSync(path.join(os.tmpdir(), 'workshop-pkgcheck-'))
let launches = 0

function launch({ exe = EXE, args = [], env = {} } = {}) {
  const dataDir = path.join(scratch, `launch-${++launches}`, PRODUCT_NAME)
  const fullEnv = { ...process.env, ...env, [TEST_DATA_VAR]: env[TEST_DATA_VAR] ?? dataDir }
  for (const name of ['ELECTRON_RUN_AS_NODE', 'NODE_OPTIONS', TEST_AGENT_VAR]) if (!(name in env)) delete fullEnv[name]
  const child = spawn(exe, args, { env: fullEnv, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  child.stdout.on('data', (chunk) => (output += chunk))
  child.stderr.on('data', (chunk) => (output += chunk))
  let exitCode
  const exited = new Promise((resolve) => child.once('exit', (code) => resolve((exitCode = code))))
  return {
    dataDir,
    child,
    output: () => output,
    exited,
    hasExited: () => exitCode !== undefined,
    async waitFor(pattern, ms) {
      const deadline = Date.now() + ms
      while (Date.now() < deadline) {
        if (pattern.test(output)) return
        if (exitCode !== undefined) break
        await sleep(250)
      }
      assert.match(output, pattern, `waited ${ms / 1000}s (exit code ${exitCode ?? 'still running'})`)
    },
    /** Force-stop the app and everything it started; returns what it had started. */
    async stop() {
      const below = exitCode === undefined ? descendantsOf(child.pid) : []
      let killNote = ''
      if (exitCode === undefined) {
        // taskkill reports an error when the app (or something it started) has just gone away by itself; what counts is the result, checked below.
        try {
          execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'pipe', encoding: 'utf8' })
        } catch (error) {
          killNote = ` (taskkill said: ${String(error.stderr || error.stdout || error.message).trim()})`
        }
      }
      await Promise.race([exited, sleep(15_000)])
      assert.ok(exitCode !== undefined, `the app itself is stopped${killNote}`)
      await sleep(1000)
      const survivors = below.filter(({ pid }) => isAlive(pid))
      assert.deepEqual(survivors, [], 'nothing it started is left running')
      return below
    },
  }
}

async function checkNormalLaunch() {
  log('== packaged app on a throwaway folder: real Code Puppy connects (no message sent) ==')
  const marker = path.join(scratch, 'node-options-ran')
  const sneaky = path.join(scratch, 'sneaky.cjs')
  writeFileSync(sneaky, `require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran')\n`)
  const app = launch({ env: { NODE_OPTIONS: `--require "${sneaky}"` } })
  try {
    await app.waitFor(/\[workshop\] window is up/, 60_000)
    log('  the window loaded and its code is running')
    await app.waitFor(/\[workshop\] Code Puppy: (ready|blocked|error)/, 120_000)
    const ready = app.output().match(/\[workshop\] Code Puppy: ready ?(\S*)/)
    assert.ok(ready, `Code Puppy didn't get ready:\n${app.output()}`)
    log(`  Code Puppy connected (version ${ready[1] || 'not reported'}; checked versions ${MANIFEST.verified.map((v) => v.codePuppy).join(', ')})`)
    assert.ok(statSync(path.join(app.dataDir, ENGINE_PROFILE_FOLDER)).isDirectory(), 'a test copy keeps its own Code Puppy profile inside the throwaway folder')
    assert.ok(statSync(path.join(app.dataDir, SANDBOX_FOLDER)).isDirectory(), 'the sandbox is inside the data folder')
    log('  its own engine profile + sandbox are inside the throwaway data folder')
    assert.equal(existsSync(marker), false, 'NODE_OPTIONS was ignored')
    log('  NODE_OPTIONS --require was ignored (fuse)')
  } finally {
    const started = await app.stop()
    log(`  stopped; it had started: ${[...new Set(started.map((p) => p.name))].join(', ') || 'nothing'}; none left running`)
  }
}

async function checkStandInIgnored() {
  log('== the scripted test agent is ignored in the packaged app ==')
  const app = launch({ env: { [TEST_AGENT_VAR]: 'scripted' } })
  try {
    await app.waitFor(/\[workshop\] Code Puppy: ready/, 120_000)
    log('  the packaged app started the normal Code Puppy agent (no test fixtures are inside it)')
  } finally {
    await app.stop()
  }
}

async function checkRefusedStart(what, options, pattern) {
  log(`== ${what} ==`)
  const app = launch(options)
  try {
    await app.waitFor(pattern, 30_000)
    assert.doesNotMatch(app.output(), /\[workshop\] (window is up|Code Puppy:)/, 'nothing started')
    log(`  refused before anything opened: ${app.output().match(pattern)[0]}`)
  } finally {
    await app.stop()
  }
}

async function checkRunAsNodeIgnored() {
  log('== ELECTRON_RUN_AS_NODE is ignored (fuse) ==')
  const marker = path.join(scratch, 'run-as-node-ran')
  const app = launch({ args: ['-e', `require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran')`], env: { ELECTRON_RUN_AS_NODE: '1' } })
  try {
    await app.waitFor(/\[workshop\] window is up/, 60_000)
    assert.equal(existsSync(marker), false)
    log('  it started as the normal app; the Node script never ran')
  } finally {
    await app.stop()
  }
}

async function checkTamperedAsar() {
  log('== a tampered app.asar refuses to run (integrity check) ==')
  const copy = path.join(scratch, 'tampered')
  cpSync(UNPACKED, copy, { recursive: true })
  const asar = path.join(copy, 'resources', 'app.asar')
  const bytes = readFileSync(asar)
  const at = bytes.indexOf(Buffer.from('refusing to start'))
  assert.ok(at > 0, 'found the main code inside app.asar')
  bytes[at] = 'R'.charCodeAt(0) // one letter of the main code changed
  writeFileSync(asar, bytes)
  const app = launch({ exe: path.join(copy, EXE_NAME) })
  try {
    await Promise.race([app.exited, sleep(30_000)])
    assert.doesNotMatch(app.output(), /\[workshop\]/, 'none of the app\u2019s code ran')
    assert.equal(existsSync(app.dataDir), false, 'it never even made its data folder')
    log(`  it ${app.hasExited() ? 'stopped by itself' : 'never got going'}; none of its code ran`)
  } finally {
    await app.stop()
  }
}

// ---------- run ----------

const before = baseline()
try {
  assert.ok(existsSync(EXE), `build first: npm run package:dir (${EXE} missing)`)
  checkContents()
  await checkFuses()
  await checkNormalLaunch()
  await checkStandInIgnored()
  await checkRefusedStart('test override pointing at the REAL data folder', { env: { [TEST_DATA_VAR]: REAL_DIRS[0] } }, /refusing to start: WORKSHOP_DATA_DIR must be inside the temp folder/)
  await checkRefusedStart('--remote-debugging-port', { args: ['--remote-debugging-port=9333'] }, /refusing to start with --remote-debugging-port/)
  await checkRefusedStart('--inspect', { args: ['--inspect=9334'] }, /refusing to start with --inspect/)
  await checkRunAsNodeIgnored()
  await checkTamperedAsar()
} finally {
  rmSync(scratch, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 })
}

log('== nothing real was touched ==')
const after = baseline()
assert.equal(after.realData[0], before.realData[0], `${PRODUCT_NAME} data folder unchanged`)
assert.equal(after.realData[1], before.realData[1], `${DEV_FOLDER_NAME} folder unchanged`)
assert.equal(after.terminalConfig, before.terminalConfig, 'terminal puppy.cfg unchanged')
assert.equal(after.plugins, before.plugins, 'plugins folder unchanged')
assert.equal(after.terminalChats, before.terminalChats, 'terminal saved chats unchanged')
log(`  real data folder: identical (names, sizes, times); dev folder: ${before.realData[1] === 'absent' ? 'still absent' : 'identical'}`)
log(`  terminal puppy.cfg sha256 ${after.terminalConfig.slice(0, 12)}...; plugins: ${after.plugins}; terminal chats: ${after.terminalChats.split(',').filter(Boolean).length}`)
assert.equal(existsSync(scratch), false, 'throwaway folders removed')
log('PACKAGE CHECK PASSED')
