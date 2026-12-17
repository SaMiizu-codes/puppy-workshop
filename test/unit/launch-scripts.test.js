// The launch scripts (npm run preview / preview:live) must at least parse: a
// syntax slip there means the app can't even be started for review.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SCRIPTS = path.join(ROOT, 'scripts')
const launchScripts = readdirSync(SCRIPTS).filter((name) => /^preview.*\.js$/.test(name))

test('there are launch scripts to check', () => {
  assert.ok(launchScripts.includes('preview.js') && launchScripts.includes('preview-seed.js'))
})

for (const name of launchScripts) {
  test(`${name} has valid syntax`, () => {
    const { status, stderr } = spawnSync(process.execPath, ['--check', path.join(SCRIPTS, name)], { encoding: 'utf8' })
    assert.equal(status, 0, stderr)
  })
}

test('preview:live refuses to start without a person at the keyboard (and does nothing else first)', () => {
  const { status, stderr, stdout } = spawnSync(process.execPath, [path.join(SCRIPTS, 'preview.js'), '--live'], { encoding: 'utf8', input: '', timeout: 30_000 })
  assert.equal(status, 1)
  assert.match(stderr, /needs you at the keyboard/)
  assert.doesNotMatch(stdout, /Preview data|Starting/, 'nothing was copied or started')
})
