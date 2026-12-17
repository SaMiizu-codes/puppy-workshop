// What the first-launch welcome says about Code Puppy.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { codePuppyReport, INSTALL_COMMANDS } from '../../src/renderer/src/code-puppy-check.js'

test('not installed: says so, with the exact install commands', () => {
  const report = codePuppyReport({ status: 'blocked', block: { kind: 'missing', problems: ['x'] } })
  assert.equal(report.tone, 'bad')
  assert.deepEqual(report.commands, INSTALL_COMMANDS)
  assert.ok(report.commands.includes('uv tool install code-puppy'))
})

test('an engine the Workshop can\u2019t use says why, and offers no command', () => {
  const report = codePuppyReport({ status: 'blocked', block: { kind: 'compatibility', problems: ['Too old'] } })
  assert.deepEqual([report.tone, report.lines, report.commands], ['bad', ['Too old'], []])
})

test('running: installed and compatible, and nothing about models (a new Code Puppy lists one for everybody, signed in or not)', () => {
  const connection = { status: 'ready', codePuppyVersion: '1.0.6', versionNotice: '' }
  assert.equal(codePuppyReport(connection).headline, 'Code Puppy 1.0.6 is installed and running.')
  assert.equal(codePuppyReport(connection).tone, 'ok')
  assert.doesNotMatch(codePuppyReport(connection).headline, /model/i)
  assert.deepEqual(codePuppyReport({ ...connection, versionNotice: 'Not checked yet' }).lines, ['Not checked yet'])
})

test('starting, failed and unknown states', () => {
  assert.equal(codePuppyReport({ status: 'starting' }).tone, 'wait')
  assert.equal(codePuppyReport({ status: 'error', detail: 'boom' }).lines[0], 'boom')
  assert.equal(codePuppyReport(undefined).tone, 'wait')
})
