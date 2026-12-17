// Protocol 2 → Workshop events, checked against messages recorded from the real
// Code Puppy 1.0.6 in M0 (test/fixtures/engine/protocol-2.json).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FIXTURE } from '../helpers/fake-engine.js'
import { answerBody, changesOf, gitStatusOf, looksLikeSnapshot, questionOf, sessionsOf, snapshotOf, toWorkshopEvent } from '../../src/main/engine/adapters/web-v2.js'

test('the recorded snapshot is recognised; something else is not', () => {
  assert.equal(looksLikeSnapshot(FIXTURE.snapshot), true)
  assert.equal(looksLikeSnapshot({ ...FIXTURE.snapshot, items: undefined }), false)
  assert.equal(looksLikeSnapshot({ type: 'snapshot' }), false)
  assert.equal(looksLikeSnapshot(null), false)
  const snapshot = snapshotOf(FIXTURE.snapshot)
  assert.equal(typeof snapshot.session.id, 'string')
  assert.equal(snapshot.version, '1.0.6')
})

test('a thinking turn becomes thought and answer items, with deltas', () => {
  const events = FIXTURE.thinkingTurn.map(toWorkshopEvent)
  const types = events.map((e) => e.type)
  assert.ok(types.includes('turn-started') && types.includes('turn-ended'))
  const thinking = events.find((e) => e.type === 'item' && e.item.kind === 'thinking')
  const answer = events.find((e) => e.type === 'item' && e.item.kind === 'assistant')
  assert.ok(thinking && answer)
  const text = (id) => [events.find((e) => e.type === 'item' && e.item.id === id).item.text, ...events.filter((e) => e.type === 'delta' && e.itemId === id).map((e) => e.text)].join('')
  assert.equal(text(thinking.item.id), 'First I sniff around.\nThen I wag.')
  assert.match(text(answer.item.id), /^Woof! Here is the \*\*answer\*\*/)
  assert.ok(events.every((e) => e.type === 'other' || e.sessionId), 'every event names its session')
  const ended = events.find((e) => e.type === 'turn-ended')
  assert.equal(ended.outcome, 'completed')
  assert.deepEqual(ended.usage, { inputTokens: 50, outputTokens: 17, requests: 1 })
})

test('an approval keeps every native choice and its diff', () => {
  const question = questionOf(FIXTURE.approval)
  assert.equal(question.kind, 'approval')
  assert.deepEqual(question.questions[0].options.map((o) => o.label), ['Approve', 'Approve for this session', 'Deny'])
  assert.equal(question.approval.tool, 'write_file')
  assert.equal(question.approval.action, 'write')
  assert.match(question.approval.diff.diff, /\+a/)
  assert.equal(questionOf({ id: 'p', questions: [], needs_user_approval: true }).kind, 'plan')
  assert.equal(questionOf({ id: 'q', questions: [{ header: 'H', question: '?', options: [] }] }).kind, 'question')
})

test('the recorded tool turn translates without unknown events', () => {
  const events = FIXTURE.toolTurn.map(toWorkshopEvent)
  const unknown = events.filter((e) => e.type === 'other').map((e) => e.raw.type)
  assert.deepEqual(unknown, [], `unknown message types: ${unknown.join(', ')}`)
  const tools = events.filter((e) => e.type === 'item' && e.item.kind === 'tool')
  assert.ok(tools.length > 0)
  assert.equal(typeof tools[0].item.tool.name, 'string')
})

test('answers go back exactly as picked, typed, or declined', () => {
  assert.deepEqual(answerBody({ choices: { 'Approve?': ['Approve for this session'] } }), { answers: [{ header: 'Approve?', selected: ['Approve for this session'] }] })
  assert.deepEqual(answerBody({ custom: { 'Approve?': 'not that file' } }), { answers: [{ header: 'Approve?', custom: 'not that file' }] })
  assert.deepEqual(answerBody({ decline: true }), { answers: null })
})

test('changes and git status, in the Workshop\u2019s words (shapes from pax 0.81 changes.py / git_actions.py)', () => {
  const changes = changesOf({
    scope: 'uncommitted',
    files: [{ path: 'garden.md', status: 'modified', added: 2, removed: 0, diff: { path: 'garden.md', diff: '@@\n+Tulips.', truncated: false }, note: null }],
    base: null,
    note: null,
    omitted: 0,
  })
  assert.deepEqual(changes.files[0], { path: 'garden.md', status: 'modified', added: 2, removed: 0, diff: { path: 'garden.md', diff: '@@\n+Tulips.', truncated: false }, note: null })
  assert.equal(changesOf({ scope: 'branch', note: 'Not a Git repository.' }).note, 'Not a Git repository.')
  assert.deepEqual(gitStatusOf({ branch: 'main', upstream: null, ahead: 1, behind: 0, files: [{ path: 'a', status: '?' }], default_branch: false, push: 'This repository has no origin remote to push to.' }), {
    branch: 'main',
    upstream: null,
    ahead: 1,
    behind: 0,
    files: [{ path: 'a', status: '?', original: null }],
    defaultBranch: false,
    push: 'This repository has no origin remote to push to.',
  })
  assert.equal(gitStatusOf(null), null, 'outside Git')
})

test('saved sessions are flattened from project → worktree → session', () => {
  const rows = sessionsOf(FIXTURE.sessions)
  assert.ok(Array.isArray(rows))
  for (const row of rows) assert.equal(typeof row.id, 'string')
  assert.deepEqual(sessionsOf([{ folder: 'C:\\p', worktrees: [{ root: 'C:\\p', sessions: [{ id: 'a', title: 'T', workspace: 'C:\\p', updated_at: 'u' }] }] }]), [
    { id: 'a', title: 'T', workspace: 'C:\\p', project: 'C:\\p', updatedAt: 'u', createdAt: null, archived: false, missing: false },
  ])
})
