// Programs the Workshop starts are found by full path, never by bare name
// (Node would run a program of that name planted in the project first).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { systemProgram } from '../../src/main/system/find-program.js'

test('Windows tools are started from System32 by full path', () => {
  assert.equal(systemProgram('taskkill', { SystemRoot: 'C:\\Windows' }), 'C:\\Windows\\System32\\taskkill.exe')
  assert.equal(systemProgram('taskkill', { SystemRoot: 'D:\\Win' }), 'D:\\Win\\System32\\taskkill.exe')
})

test('stopping the engine kills it with the full-path taskkill', () => {
  const source = readFileSync(new URL('../../src/main/engine/process.js', import.meta.url), 'utf8')
  assert.match(source, /run\(systemProgram\('taskkill'\)/)
  assert.doesNotMatch(source, /(run|execFile|spawn)\('taskkill'/, 'never a bare name (it could be picked up from the current folder)')
})
