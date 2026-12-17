// Version comparison and the verified-version manifest: never promise more than was checked.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareVersions, isPrerelease, parseVersion } from '../../src/main/engine/versions.js'
import { CompatStatus, MANIFEST, judge, updateAdvice } from '../../src/main/engine/compat.js'
import { versionsIn } from '../../src/main/engine/installed.js'

test('versions order the way PyPI orders them', () => {
  const ordered = ['0.0.945', '1.0.0.dev1', '1.0.0a1', '1.0.0b2', '1.0.0rc1', '1.0.0', '1.0.0.post1', '1.0.6', '1.0.10', '1.1.0']
  for (let i = 0; i < ordered.length - 1; i++) {
    assert.equal(compareVersions(ordered[i], ordered[i + 1]), -1, `${ordered[i]} < ${ordered[i + 1]}`)
    assert.equal(compareVersions(ordered[i + 1], ordered[i]), 1)
  }
  assert.equal(compareVersions('1.0', '1.0.0'), 0)
  assert.equal(parseVersion('not a version'), null)
  assert.equal(isPrerelease('1.1.0rc1'), true)
  assert.equal(isPrerelease('1.0.6'), false)
})

test('the installed versions are read from the dist-info folders', () => {
  const list = () => ['code_puppy-1.0.6.dist-info', 'pydantic_ai_pax-0.81.0.dist-info', 'pydantic_ai-2.81.0.dist-info', 'code_puppy']
  assert.deepEqual(versionsIn('x', list), { codePuppy: '1.0.6', pax: '0.81.0' })
  assert.deepEqual(versionsIn('x', () => { throw new Error('gone') }), { codePuppy: null, pax: null })
})

test('verified, unverified, unsupported and missing', () => {
  assert.equal(judge({ codePuppy: '1.0.6', pax: '0.81.0' }).status, CompatStatus.VERIFIED)
  assert.equal(judge({ codePuppy: '1.0.6', pax: '0.81.0', shapeOk: true }).status, CompatStatus.VERIFIED)
  const newer = judge({ codePuppy: '1.0.7', pax: '0.82.0', shapeOk: true })
  assert.equal(newer.status, CompatStatus.UNVERIFIED)
  assert.match(newer.reason, /hasn.t been checked/)
  assert.equal(judge({ codePuppy: '1.0.6', pax: '0.81.1' }).status, CompatStatus.UNVERIFIED, 'a different pax is not the checked pair')
  assert.equal(judge({ codePuppy: '0.0.945' }).status, CompatStatus.UNSUPPORTED)
  assert.equal(judge({ codePuppy: '1.0.9', shapeOk: false }).status, CompatStatus.UNSUPPORTED)
  assert.equal(judge({ codePuppy: null }).status, CompatStatus.MISSING)
  assert.equal(judge({ codePuppy: 'banana' }).status, CompatStatus.UNSUPPORTED)
})

test('updates: verified ones are allowed, unverified ones need an explicit yes, older ones are refused', () => {
  assert.deepEqual(updateAdvice(MANIFEST.verified[0].codePuppy), { verified: true, allowed: true, reason: '' })
  const unverified = updateAdvice('1.2.0')
  assert.equal(unverified.verified, false)
  assert.equal(unverified.allowed, true)
  assert.match(unverified.reason, /only be installed if you confirm/)
  assert.equal(updateAdvice('0.0.945').allowed, false)
  assert.equal(updateAdvice('nope').allowed, false)
})
