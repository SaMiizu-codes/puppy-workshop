// Development and test copies never use the user's real Code Puppy profile.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { engineProfile, NATIVE_OPT_IN } from '../../src/main/engine/profile.js'

test('the installed Workshop shares the user\u2019s own Code Puppy profile', () => {
  assert.deepEqual(engineProfile({ mode: 'installed', dataDir: 'C:\\data' }), { env: {}, args: [], native: true, folder: null })
})

test('development and test copies get a separate profile in their own data folder', () => {
  for (const mode of ['dev', 'preview', 'test']) {
    const profile = engineProfile({ mode, dataDir: 'C:\\data', env: {} })
    assert.equal(profile.native, false)
    assert.equal(profile.folder, path.join('C:\\data', 'engine-profile'))
    assert.deepEqual(Object.keys(profile.env).sort(), ['CLAUDE_CODE_CREDENTIALS', 'XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME'])
    assert.equal(profile.env.CLAUDE_CODE_CREDENTIALS, 'file', 'Claude\u2019s sign-in stays inside the profile instead of the user\u2019s own OS keyring')
    for (const [name, folder] of Object.entries(profile.env)) if (name.startsWith('XDG_')) assert.ok(folder.startsWith(profile.folder))
  }
})

test('the offline test model is only ever used by a test copy, and only that exact model', () => {
  assert.deepEqual(engineProfile({ mode: 'test', dataDir: 'C:\\data', env: { WORKSHOP_TEST_ENGINE_MODEL: 'test' } }).args, ['-m', 'test'])
  assert.deepEqual(engineProfile({ mode: 'test', dataDir: 'C:\\data', env: { WORKSHOP_TEST_ENGINE_MODEL: 'anthropic:claude' } }).args, [])
  assert.deepEqual(engineProfile({ mode: 'dev', dataDir: 'C:\\data', env: { WORKSHOP_TEST_ENGINE_MODEL: 'test' } }).args, [])
  assert.deepEqual(engineProfile({ mode: 'installed', dataDir: 'C:\\data', env: { WORKSHOP_TEST_ENGINE_MODEL: 'test' } }).args, [])
})

test('only a development copy can opt in to the real profile, never a test copy', () => {
  assert.equal(engineProfile({ mode: 'dev', dataDir: 'C:\\data', env: { [NATIVE_OPT_IN]: '1' } }).native, true)
  assert.equal(engineProfile({ mode: 'preview', dataDir: 'C:\\data', env: { [NATIVE_OPT_IN]: '1' } }).native, true)
  assert.equal(engineProfile({ mode: 'preview', dataDir: 'C:\\data', env: {} }).native, false, 'a preview is isolated unless it is asked, explicitly, to go live')
  assert.equal(engineProfile({ mode: 'test', dataDir: 'C:\\data', env: { [NATIVE_OPT_IN]: '1' } }).native, false)
  assert.equal(engineProfile({ mode: 'dev', dataDir: 'C:\\data', env: { [NATIVE_OPT_IN]: 'yes' } }).native, false)
  assert.throws(() => engineProfile({ mode: 'dev', dataDir: '' }), /own data folder/)
})
