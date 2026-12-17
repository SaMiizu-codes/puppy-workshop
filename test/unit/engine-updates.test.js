// Updating Code Puppy from the Workshop: never automatic, exact versions only,
// unverified ones only with an explicit yes, the engine stopped and started
// around the install, and a way back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CodePuppyUpdates, releasesOf } from '../../src/main/engine/updates.js'
import { codePuppyCommand, codePuppyToolDir, findUv } from '../../src/main/engine/installed.js'

const FEED = {
  releases: {
    '1.0.5': [{ yanked: false }],
    '1.0.6': [{ yanked: false }],
    '1.0.7': [{ yanked: false }],
    '1.1.0rc1': [{ yanked: false }],
    '1.0.8': [{ yanked: true }],
    '9.9.9': [],
    'nonsense; rm -rf': [{}],
  },
}

function setUp({ installedVersion = '1.0.6', uvCode = 0, installs = true } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'workshop-updates-'))
  let version = installedVersion
  const calls = []
  const engine = {
    stop: () => calls.push('stop'),
    start: async () => (calls.push('start'), { state: 'ready' }),
  }
  const updates = new CodePuppyUpdates({
    engine,
    installed: () => ({ codePuppy: version, pax: '0.81.0' }),
    runUv: async (args) => {
      calls.push(['uv', ...args])
      if (installs && uvCode === 0) version = args[2].split('==')[1]
      return { code: uvCode, output: uvCode ? 'error: no such version' : 'Installed 1 executable: code-puppy' }
    },
    readFeed: async () => FEED,
    stateDir: dir,
  })
  return { updates, calls, dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

test('the newest stable release, leaving out yanked, empty, pre-release and nonsense ones', () => {
  assert.deepEqual(releasesOf(FEED), { latest: '1.0.7', versions: ['1.0.5', '1.0.6', '1.0.7', '1.1.0rc1'] })
  assert.deepEqual(releasesOf(null), { latest: null, versions: [] })
})

test('check says what is installed, what is newest, and whether it was checked with this Workshop', async () => {
  const { updates, cleanup } = setUp()
  try {
    const check = await updates.check()
    assert.equal(check.installed, '1.0.6')
    assert.equal(check.latest, '1.0.7')
    assert.equal(check.newer, true)
    assert.equal(check.advice.verified, false)
    assert.equal(check.previous, null)
  } finally {
    cleanup()
  }
})

test('an unverified version needs an explicit yes; the engine is stopped, uv runs the exact pin, the engine starts again', async () => {
  const { updates, calls, cleanup } = setUp()
  try {
    await assert.rejects(updates.install('1.0.7'), /only be installed if you confirm/)
    assert.deepEqual(calls, [], 'nothing ran')
    const done = await updates.install('1.0.7', { confirmedUnverified: true })
    assert.deepEqual(calls, ['stop', ['uv', 'tool', 'install', 'code-puppy==1.0.7', '--force'], 'start'])
    assert.equal(done.succeeded, true)
    assert.equal('ok' in done, false, 'never `ok`: that name is the IPC answer\u2019s own')
    assert.equal(done.version, '1.0.7')
    assert.equal(done.previous, '1.0.6', 'the way back is remembered')
  } finally {
    cleanup()
  }
})

test('going back installs the version before; nonsense, too-old and missing versions are refused', async () => {
  const { updates, calls, cleanup } = setUp()
  try {
    await assert.rejects(updates.rollback(), /no earlier version/)
    await updates.install('1.0.7', { confirmedUnverified: true })
    const back = await updates.rollback()
    assert.equal(back.version, '1.0.6')
    assert.deepEqual(calls.at(-2), ['uv', 'tool', 'install', 'code-puppy==1.0.6', '--force'])
    for (const bad of ['1.0.6 --index-url http://evil', 'latest', '1.0.6;calc', '0.0.945', '']) {
      await assert.rejects(updates.install(bad, { confirmedUnverified: true }), Error, bad)
    }
  } finally {
    cleanup()
  }
})

test('a failed install still starts Code Puppy again, and says so', async () => {
  const { updates, calls, cleanup } = setUp({ uvCode: 2 })
  try {
    const done = await updates.install('1.0.6')
    assert.equal(done.succeeded, false)
    assert.match(done.output, /no such version/)
    assert.equal(calls.at(-1), 'start')
  } finally {
    cleanup()
  }
})

test('the installed Code Puppy is read where uv itself would put it (UV_TOOL_DIR / UV_TOOL_BIN_DIR honoured)', () => {
  assert.equal(codePuppyToolDir({ UV_TOOL_DIR: 'D:\\tools' }), path.join('D:\\tools', 'code-puppy'))
  assert.equal(codePuppyCommand('C:\\nobody', { UV_TOOL_BIN_DIR: 'Z:\\nowhere' }), null)
  const seen = new Set([path.join('C:\\Users\\me', '.local', 'bin', 'uv.exe')])
  assert.equal(findUv({ env: { PATH: '' }, home: 'C:\\Users\\me', exists: (p) => seen.has(p) }), path.join('C:\\Users\\me', '.local', 'bin', 'uv.exe'))
  assert.equal(findUv({ env: { PATH: `relative${path.delimiter}D:\\uv` }, home: 'C:\\x', exists: (p) => p === path.join('D:\\uv', 'uv.exe') }), path.join('D:\\uv', 'uv.exe'))
  assert.equal(findUv({ env: { PATH: 'relative' }, home: 'C:\\x', exists: (p) => p === path.join('relative', 'uv.exe') }), null, 'never a relative folder')
})
