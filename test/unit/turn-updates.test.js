// What the window is shown for each engine event of a turn: words, thoughts, tool steps.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { turnUpdates } from '../../src/main/engine/turn-updates.js'

const turnOf = () => ({ items: new Map() })

test('items: words and thoughts show their text, the user\u2019s own message and turn markers show nothing', () => {
  const turn = turnOf()
  assert.deepEqual(turnUpdates(turn, { type: 'item', item: { id: 'a', kind: 'assistant', text: 'Woof' } }), [{ type: 'text', text: 'Woof' }])
  assert.deepEqual(turnUpdates(turn, { type: 'item', item: { id: 't', kind: 'thinking', text: 'hmm' } }), [{ type: 'thought', text: 'hmm' }])
  assert.deepEqual(turnUpdates(turn, { type: 'item', item: { id: 'e', kind: 'assistant', text: '' } }), [], 'nothing to show yet')
  assert.deepEqual(turnUpdates(turn, { type: 'item', item: { id: 'u', kind: 'user', text: 'hi' } }), [])
  assert.deepEqual(turnUpdates(turn, { type: 'item', item: { id: 'x', kind: 'turn' } }), [])
  assert.deepEqual(turnUpdates(turn, { type: 'item', item: null }), [])
  assert.equal(turn.items.has('u'), false, 'the user\u2019s message is not part of what the turn shows')
})

test('deltas follow what kind of item they belong to; unknown items show nothing', () => {
  const turn = turnOf()
  turnUpdates(turn, { type: 'item', item: { id: 'a', kind: 'assistant', text: '' } })
  turnUpdates(turn, { type: 'item', item: { id: 't', kind: 'thinking', text: '' } })
  assert.deepEqual(turnUpdates(turn, { type: 'delta', itemId: 'a', text: ' more' }), [{ type: 'text', text: ' more' }])
  assert.deepEqual(turnUpdates(turn, { type: 'delta', itemId: 't', text: ' more' }), [{ type: 'thought', text: ' more' }])
  assert.deepEqual(turnUpdates(turn, { type: 'delta', itemId: 'nope', text: 'x' }), [])
})

test('a tool item starts in progress; its arguments, output, diff and end update the same step', () => {
  const turn = turnOf()
  const [start] = turnUpdates(turn, { type: 'item', item: { id: 'c1', kind: 'tool', tool: { name: 'read_file', args: '{"path":"x"}', state: 'running' } } })
  assert.equal(start.type, 'tool')
  assert.equal(start.id, 'c1')
  assert.equal(start.status, 'in_progress')
  assert.equal(start.title, 'Read x')
  const [args] = turnUpdates(turn, { type: 'tool-args', itemId: 'c1', args: '{"path":"y"}' })
  assert.equal(args.title, 'Read y')
  assert.equal(args.status, 'in_progress')
  assert.deepEqual(turnUpdates(turn, { type: 'tool-args', itemId: 'unknown', args: '{}' }), [])

  turnUpdates(turn, { type: 'tool-output', itemId: 'c1', text: 'ab' })
  assert.deepEqual(turnUpdates(turn, { type: 'tool-output', itemId: 'c1', text: 'cd' }), [{ type: 'tool', id: 'c1', output: 'abcd' }], 'output adds up')
  assert.equal(turnUpdates(turn, { type: 'tool-output', itemId: 'c1', text: 'z'.repeat(5000) })[0].output.length, 4000, 'only the tail is kept')
  assert.deepEqual(turnUpdates(turn, { type: 'tool-output', itemId: 'unknown', text: 'x' }), [])

  assert.deepEqual(turnUpdates(turn, { type: 'diff', itemId: 'c1', diff: { path: 'a.txt', diff: '+a' } }), [{ type: 'tool', id: 'c1', output: '+a', paths: ['a.txt'] }])
  assert.deepEqual(turnUpdates(turn, { type: 'diff', itemId: 'c1', diff: { path: '', diff: '+a' } })[0].paths, [])
})

test('a finished step is completed or failed; a failure carries a short note of what went wrong', () => {
  const turn = turnOf()
  assert.deepEqual(turnUpdates(turn, { type: 'tool-done', itemId: 'c1', state: 'done', text: 'ok' }), [{ type: 'tool', id: 'c1', status: 'completed' }])
  const [failed] = turnUpdates(turn, { type: 'tool-done', itemId: 'c1', state: 'error', text: 'x'.repeat(500) })
  assert.equal(failed.status, 'failed')
  assert.equal(failed.problem.length, 300)
  assert.equal(turnUpdates(turn, { type: 'tool-done', itemId: 'c1', state: 'interrupted', text: 'stopped' })[0].status, 'failed')
})

test('a delegated call is its own step, named after its parent and its own id', () => {
  const turn = turnOf()
  const [start] = turnUpdates(turn, { type: 'sub-call', itemId: 'c1', call: { id: 's1', name: 'read_file', args: '{"path":"z"}' } })
  assert.equal(start.id, 'c1:s1')
  assert.equal(start.status, 'in_progress')
  assert.equal(start.title, 'Read z')
  assert.deepEqual(turnUpdates(turn, { type: 'sub-call-done', itemId: 'c1', callId: 's1', state: 'done', text: '' }), [{ type: 'tool', id: 'c1:s1', status: 'completed' }])
  assert.equal(turnUpdates(turn, { type: 'sub-call-done', itemId: 'c1', callId: 's1', state: 'error', text: 'bad' })[0].problem, 'bad')
})

test('events that are not about what the turn shows give nothing', () => {
  for (const type of ['turn-started', 'turn-ended', 'notice', 'status', 'queue', 'title', 'live', 'other']) assert.deepEqual(turnUpdates(turnOf(), { type }), [])
})
