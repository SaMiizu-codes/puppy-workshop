// The package check records the terminal's old puppy.cfg before and after, to prove it was left alone.
// A computer that never had one (a clean CI runner) must give "absent", not a crash.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fingerprintFile } from '../helpers/system.js'

test('a file is fingerprinted by its contents, and a missing file is "absent"', () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'fingerprint-test-'))
  try {
    const one = path.join(folder, 'one.cfg')
    const same = path.join(folder, 'same.cfg')
    const other = path.join(folder, 'other.cfg')
    writeFileSync(one, 'a=1\n')
    writeFileSync(same, 'a=1\n')
    writeFileSync(other, 'a=2\n')
    assert.match(fingerprintFile(one), /^[0-9a-f]{64}$/)
    assert.equal(fingerprintFile(one), fingerprintFile(same), 'same contents, same fingerprint')
    assert.notEqual(fingerprintFile(one), fingerprintFile(other), 'changed contents, changed fingerprint')
    assert.equal(fingerprintFile(path.join(folder, 'missing.cfg')), 'absent')
    assert.equal(fingerprintFile(path.join(folder, 'no-such-folder', 'puppy.cfg')), 'absent', 'also when the folder itself is missing')
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
