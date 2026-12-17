// GitHub can never replace or change a release by itself: the first public installer is the one built and tested
// by hand, so no workflow may create, edit or upload to a release, or be started by a tag.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

// The public repository has .github/workflows; the private one keeps them in public-overlay/.
const folder = ['.github/workflows', 'public-overlay/.github/workflows'].map((p) => path.join(process.cwd(), p)).find(existsSync)
const workflows = readdirSync(folder).map((name) => [name, readFileSync(path.join(folder, name), 'utf8')])

test('no workflow touches a release, writes to the repository, or starts from a tag', () => {
  assert.ok(workflows.length >= 2, 'the CI and trial-build workflows are there')
  for (const [name, text] of workflows) {
    assert.doesNotMatch(text, /action-gh-release|gh release|releases\/|upload-release-asset|create-release/i, `${name} cannot create or change a release`)
    assert.doesNotMatch(text, /contents:\s*write/, `${name} has read-only access to the repository`)
    assert.doesNotMatch(text, /^\s*tags:/m, `${name} is not started by a tag`)
  }
})

test('there is no workflow called Release, and the trial installer build only runs when someone starts it', () => {
  assert.equal(workflows.some(([name]) => /^release\./.test(name)), false)
  const trial = workflows.find(([name]) => name === 'trial-installer.yml')?.[1]
  assert.ok(trial, 'the trial installer build exists')
  assert.match(trial, /^on:\s*\n\s+workflow_dispatch:\s*$/m)
  assert.doesNotMatch(trial, /^\s+(push|pull_request|schedule|release|workflow_run):/m)
  assert.match(trial, /name: installer-trial/, 'its installer is only kept as a workflow artifact')
})
