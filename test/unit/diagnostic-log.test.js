import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildDiagnosticLog } from '../../src/renderer/src/diagnostic-log.js'

const at = '2026-11-20T18:00:05Z'
const context = (activity, extra = {}) => ({
  project: { name: 'Bakery' },
  chatTitle: 'Soup ideas',
  chatId: 'sess_abc',
  replyNumber: 2,
  message: { phase: 'failed', error: 'Biscuit hit a snag.', activity },
  connection: { status: 'ready', detail: '', permissionMode: 'read-only' },
  names: { puppy: 'Biscuit', owner: 'Ana', workshop: 'Biscuit’s Bench' },
  now: new Date(2026, 10, 20, 12, 0, 0),
  ...extra,
})

const activity = [
  { kind: 'thought', at, text: 'Secret thinking about MARMALADE' },
  { kind: 'tool', at, title: 'Run: dir', status: 'failed', command: 'dir', paths: ['C:/Users/me/x.txt'], problem: 'denied' },
  { kind: 'permission', at, title: 'Edit x', detail: 'C:/x', answer: 'declined', answerLabel: 'Reject' },
  { kind: 'error', at, text: 'Code Puppy said: overloaded' },
  { kind: 'thought', at: null, text: null, unsaved: true },
]

test('thinking notes are left out unless asked for', () => {
  const log = buildDiagnosticLog(context(activity))
  assert.ok(!log.includes('MARMALADE'))
  assert.match(log, /Thinking notes: not included/)
  assert.match(log, /Thinking note: not included \(31 characters\)/)
  const withThinking = buildDiagnosticLog(context(activity, { includeThinking: true }))
  assert.ok(withThinking.includes('Secret thinking about MARMALADE'))
})

test('the log says what happened, plainly, in order', () => {
  const log = buildDiagnosticLog(context(activity))
  for (const expected of [
    'Project: Bakery',
    'Chat: "Soup ideas" [sess_abc]',
    'Reply: #2, did not finish (failed)',
    'Biscuit’s Bench diagnostic log',
    'Biscuit status: ready, Code Puppy permission mode: read-only',
    'Shown in the chat: Biscuit hit a snag.',
    'Tool: Run: dir (failed)',
    'command: dir',
    'file: C:/Users/me/x.txt',
    'problem: denied',
    'Permission asked: Edit x: declined ("Reject")',
    'Code Puppy said: overloaded',
    "[time not saved] Thinking note: Code Puppy didn't save this one",
  ]) {
    assert.ok(log.includes(expected), `missing: ${expected}`)
  }
  assert.ok(log.indexOf('Tool:') < log.indexOf('Permission asked') && log.indexOf('Permission asked') < log.indexOf('Problem:'))
})

test('a reply with nothing recorded says so', () => {
  const log = buildDiagnosticLog(context([], { chatTitle: '', chatId: null }))
  assert.match(log, /nothing was recorded for this reply/)
  assert.match(log, /Chat: new chat \(not saved yet\)/)
})
