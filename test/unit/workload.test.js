// What the window shows about models, tokens, costs and tasks comes only from
// what Code Puppy reports; nothing is guessed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { statusOf, taskOf, toWorkshopEvent } from '../../src/main/engine/adapters/web-v2.js'
import { Workload } from '../../src/main/engine/workload.js'
import { chatReducer, initialChatState } from '../../src/renderer/src/chat-state.js'
import { ALLOWANCE_NOTE, contextText, costText, dollars, tokensText } from '../../src/renderer/src/usage-text.js'

const status = (fields = {}) => statusOf({ model: 'claude-opus', activity: 'ready', context_tokens: 100, context_window: 1000, cost: null, ...fields })
const rawTask = { id: 't1', parent_id: null, agent: 'explore', model: 'gpt-x', prompt: 'look around', status: 'running', outcome: null, background: true, activity: 'thinking', usage: { input_tokens: 5, output_tokens: 2, requests: 1 }, started_at: 'a', finished_at: null }

test('a cost arrives as text from Code Puppy and becomes a number (never crashes the window)', () => {
  assert.equal(status({ cost: '0.01234500' }).cost, 0.012345)
  assert.equal(status({ cost: '$0.5' }).cost, 0.5)
  assert.equal(status({ cost: null }).cost, null)
  assert.equal(status({ cost: 'n/a' }).cost, null)
  assert.equal(status({ cost: '1', cost_is_lower_bound: true }).costIsLowerBound, true)
})

test('a delegated task keeps its agent, its own model and what it reported', () => {
  const task = taskOf(rawTask)
  assert.deepEqual({ agent: task.agent, model: task.model, status: task.status, background: task.background, usage: task.usage }, { agent: 'explore', model: 'gpt-x', status: 'running', background: true, usage: { inputTokens: 5, outputTokens: 2, requests: 1 } })
  assert.equal(taskOf({ ...rawTask, model: null }).model, null, 'no model named: none invented')
  assert.equal(taskOf(null), null)
  assert.equal(toWorkshopEvent({ type: 'task', session: 's', task: rawTask }).task.id, 't1')
})

test('the workload follows sessions, turns and tasks, and says nothing it was not told', () => {
  const load = new Workload()
  assert.equal(load.apply({ type: 'snapshot', sessionId: 's', session: { id: 's', title: 'Garden' }, running: false, status: status(), tasks: [taskOf(rawTask)] }), true)
  assert.equal(load.apply({ type: 'status', sessionId: 's', status: status() }), false, 'the same status again changes nothing')
  load.apply({ type: 'turn-started', sessionId: 's' })
  load.apply({ type: 'status', sessionId: 's', status: status({ run: { input_tokens: 10, output_tokens: 4, requests: 1 }, cost: '0.002' }) })
  let view = load.view()
  assert.equal(view.sessions[0].busy, true)
  assert.deepEqual(view.sessions[0].running, { inputTokens: 10, outputTokens: 4, requests: 1 })
  load.apply({ type: 'turn-ended', sessionId: 's', outcome: 'completed', usage: { inputTokens: 12, outputTokens: 6, requests: 2 } })
  load.apply({ type: 'turn-started', sessionId: 's' })
  load.apply({ type: 'turn-ended', sessionId: 's', outcome: 'completed', usage: { inputTokens: 1, outputTokens: 1, requests: 1 } })
  view = load.view()
  assert.deepEqual(view.sessions[0].tokens, { inputTokens: 13, outputTokens: 7, requests: 3 })
  assert.equal(view.sessions[0].busy, false)
  assert.equal(view.sessions[0].running, null)
  assert.equal(view.sessions[0].model, 'claude-opus')
  assert.equal(view.sessions[0].cost, 0.002)
  assert.equal(view.tasks[0].sessionId, 's')
  load.apply({ type: 'task', sessionId: 's', task: { ...taskOf(rawTask), status: 'finished', outcome: 'completed' } })
  assert.equal(load.view().tasks[0].status, 'finished')
  // A status without a model keeps the one already known.
  load.apply({ type: 'status', sessionId: 's', status: status({ model: '' }) })
  assert.equal(load.view().sessions[0].model, 'claude-opus')
  // A chat that is no longer live goes, with its tasks; a restart clears everything.
  load.apply({ type: 'live', sessions: [] })
  assert.deepEqual(load.view(), { sessions: [], tasks: [] })
  load.apply({ type: 'status', sessionId: 'x', status: status() })
  load.reset()
  assert.deepEqual(load.view(), { sessions: [], tasks: [] })
})

test('usage is worded as estimate vs reported, and allowance is never made up', () => {
  assert.equal(costText(0.0123), 'estimated cost $0.0123')
  assert.equal(costText(0.5, true), 'estimated cost at least $0.5000')
  assert.equal(costText(null), '')
  assert.equal(dollars(0.00001), '<$0.0001')
  assert.equal(contextText({ contextTokens: 50, contextWindow: 200 }), '50 of 200 tokens (25%)')
  assert.equal(contextText({}), '')
  assert.equal(tokensText({ inputTokens: 1200, outputTokens: 340, requests: 1 }), '1,200 in, 340 out, 1 request')
  assert.equal(tokensText({ inputTokens: 0, outputTokens: 0, requests: 0 }), '')
  assert.match(ALLOWANCE_NOTE, /not provided/)
})

test('a reply carries the model that answered, and the workload reaches the window', () => {
  const connected = chatReducer(initialChatState, { type: 'status', payload: { ...initialChatState.connection, model: 'claude-opus' } })
  const sent = chatReducer(connected, { type: 'user-sent', payload: { projectId: 'p', key: 'new:p', text: 'hi' } })
  assert.equal(sent.pages['new:p'].messages.at(-1).model, 'claude-opus')
  const done = chatReducer(sent, { type: 'turn-finished', payload: { stopReason: 'end_turn', model: 'gpt-x' } })
  assert.equal(done.pages['new:p'].messages.at(-1).model, 'gpt-x', 'the model Code Puppy ended on')
  const unknown = chatReducer(initialChatState, { type: 'user-sent', payload: { projectId: 'p', key: 'new:p', text: 'hi' } })
  assert.equal('model' in unknown.pages['new:p'].messages.at(-1), false, 'no model is invented')
  const loaded = chatReducer(initialChatState, { type: 'workload', payload: { sessions: [{ id: 's' }], tasks: [] } })
  assert.equal(loaded.workload.sessions[0].id, 's')
})
