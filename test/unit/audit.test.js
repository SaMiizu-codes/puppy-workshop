// The privacy audit: it finds secrets and personal information, and the one GitHub user name a repository
// declares as its owner is public by choice, so only that name is let through.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { audit, declaredOwner } from '../../scripts/public/audit.js'

function folderWith(files) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'audit-test-'))
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(root, name), text)
  return root
}
const PACKAGE = (url) => JSON.stringify({ name: 'x', repository: { type: 'git', url } })
// Built from pieces, so this file itself stays clean when the public repository is audited.
const NAMES = [['Sam', 'ii'], ['Ro', 'ux']].map((pieces) => pieces.join(''))
const SHORT_NAME = `${['SAMI', 'IZ'].join('')}~1` // the Windows 8.3 form of a user folder
const KEY_LINE = `const ${['api', 'Key'].join('')} = '${'abcdefghij'.repeat(3)}'`

test('the owner a package.json declares is read from its repository (or homepage) address, and only from GitHub', () => {
  const read = (files) => {
    const root = folderWith(files)
    try {
      return declaredOwner(root)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
  assert.equal(read({ 'package.json': PACKAGE('git+https://github.com/SaMiizu-codes/puppy-workshop.git') }), 'SaMiizu-codes')
  assert.equal(read({ 'package.json': JSON.stringify({ homepage: 'https://github.com/someone/thing' }) }), 'someone')
  assert.equal(read({ 'package.json': PACKAGE('https://example.com/someone/thing') }), null)
  assert.equal(read({ 'package.json': JSON.stringify({ name: 'private' }) }), null, 'the private repository declares none')
  assert.equal(read({}), null, 'no package.json at all')
})

test('a repository\u2019s own public owner name is not a personal name there: in its address, its app id and its docs', () => {
  const root = folderWith({
    'package.json': PACKAGE('git+https://github.com/SaMiizu-codes/puppy-workshop.git'),
    'README.md': 'Download it from https://github.com/SaMiizu-codes/puppy-workshop/releases (app id io.github.samiizu-codes.puppy-workshop).',
  })
  try {
    assert.deepEqual(audit(root), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('everything else still counts: a personal name or secret next to the owner is found, and a repository with no owner allows nothing', () => {
  const owned = folderWith({
    'package.json': PACKAGE('git+https://github.com/SaMiizu-codes/puppy-workshop.git'),
    'a.md': `Made for ${NAMES[0]} by ${NAMES[1]}, see https://github.com/SaMiizu-codes/puppy-workshop`,
    'b.js': KEY_LINE,
    'd.md': `the temp folder is ${SHORT_NAME}`,
  })
  const unowned = folderWith({ 'package.json': JSON.stringify({ name: 'private' }), 'c.md': 'github.com/SaMiizu-codes/puppy-workshop' })
  try {
    const kinds = audit(owned).map((finding) => `${finding.file}:${finding.kind}`)
    assert.deepEqual(kinds.sort(), ['a.md:personal-name', 'b.js:secret', 'd.md:personal-name'])
    assert.deepEqual(audit(unowned).map((finding) => finding.kind), ['personal-name'])
  } finally {
    for (const root of [owned, unowned]) rmSync(root, { recursive: true, force: true })
  }
})
