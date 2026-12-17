// The Workshop's profile: an existing install opens as this build's own
// profile (when it has one) with nothing asked; a brand-new one starts neutral
// with the welcome to do.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { FLAVOUR } from '../../src/main/flavour.js'
import { NEW_PROFILE, ProfileStore } from '../../src/main/profile-store.js'
import { possessive } from '../../src/renderer/src/profile.js'

const withDir = (run) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'workshop-profile-'))
  try {
    run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('an install from before profiles keeps this build\u2019s own profile, welcome already done, and that is remembered', (t) => {
  const own = FLAVOUR.existingInstallProfile
  if (!own) return t.skip('this build has no profile for installs from before profiles')
  for (const earlier of ['projects.json', 'conversations.json', 'appearance.json']) {
    withDir((dir) => {
      writeFileSync(path.join(dir, earlier), '{}')
      const expected = { ...own, projectsFolder: null } // an existing install has no projects folder until she picks one in settings
      assert.deepEqual(new ProfileStore({ dataDir: dir }).get(), expected, earlier)
      assert.deepEqual(JSON.parse(readFileSync(path.join(dir, 'profile.json'), 'utf8')), expected, 'written down')
    })
  }
})

test('a new install starts neutral, with the welcome to do; nothing is written until it is saved', () => {
  withDir((dir) => {
    const store = new ProfileStore({ dataDir: dir })
    assert.deepEqual(store.get(), NEW_PROFILE)
    assert.equal(store.get().firstLaunchDone, false)
    const saved = store.update({ puppyName: '  Biscuit ', ownerName: 'Ana', workshopName: 'Biscuit\u2019s Bench', accent: 'mint', firstLaunchDone: true })
    assert.deepEqual(saved, { workshopName: 'Biscuit\u2019s Bench', puppyName: 'Biscuit', ownerName: 'Ana', accent: 'mint', firstLaunchDone: true, projectsFolder: null })
    assert.deepEqual(new ProfileStore({ dataDir: dir }).get(), saved, 'kept across starts')
  })
})

test('bad values never stick: empty names keep the old ones, unknown accents are ignored, control characters dropped', () => {
  withDir((dir) => {
    const store = new ProfileStore({ dataDir: dir })
    const saved = store.update({ puppyName: '   ', workshopName: 'A\u0000B\u0007', accent: 'neon', ownerName: 'x'.repeat(100) })
    assert.equal(saved.puppyName, 'Puppy')
    assert.equal(saved.workshopName, 'AB')
    assert.equal(saved.accent, 'periwinkle')
    assert.equal(saved.ownerName.length, 40)
    writeFileSync(path.join(dir, 'profile.json'), '{"accent": 5, "firstLaunchDone": "yes"}')
    const odd = new ProfileStore({ dataDir: dir }).get()
    assert.equal(odd.accent, 'periwinkle')
    assert.equal(odd.firstLaunchDone, false)
  })
})

test('possessives as English writes them', () => {
  assert.equal(possessive('Biscuit'), 'Biscuit\u2019s')
  assert.equal(possessive('Nils'), 'Nils\u2019')
})
