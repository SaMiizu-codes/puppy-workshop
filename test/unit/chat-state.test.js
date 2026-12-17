import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  chatReducer,
  conversationIdOf,
  draftKey,
  initialChatState,
  listFor,
  listProblemFor,
  messagesFromTranscript,
  openKeyFor,
  pageFor,
} from '../../src/renderer/src/chat-state.js'

const run = (actions, state = initialChatState) => actions.reduce(chatReducer, state)
const DRAFT = draftKey('p1')
const newChat = (projectId = 'p1') => ({ type: 'new-chat', payload: { projectId } })
const sent = (text, key = DRAFT, projectId = 'p1') => ({ type: 'user-sent', payload: { projectId, key, text } })
const text = (t) => ({ type: 'update', payload: { type: 'text', text: t } })
const finished = (stopReason = 'end_turn') => ({ type: 'turn-finished', payload: { stopReason } })
const chat = (id, projectId = 'p1', updatedAt = '2026-11-20T10:00:00Z') => ({ id, projectId, title: id, updatedAt })
const saved = (conversation, isNew = false) => ({ type: 'conversation-saved', payload: { conversation, isNew } })
const messagesIn = (state, key) => pageFor(state, key).messages
const lastIn = (state, key) => messagesIn(state, key).at(-1)

test('a new chat is a draft until its first message is saved', () => {
  const state = run([newChat(), sent('hi')])
  assert.equal(openKeyFor(state, 'p1'), DRAFT)
  assert.equal(conversationIdOf(DRAFT), null)
  assert.deepEqual(messagesIn(state, DRAFT).map((m) => [m.role, m.phase ?? null]), [['user', null], ['puppy', 'streaming']])
  assert.deepEqual(state.turn, { projectId: 'p1', key: DRAFT })
})

test('once saved, the draft becomes the real chat and the reply keeps streaming into it', () => {
  const state = run([
    { type: 'conversations-listed', payload: { projectId: 'p1', conversations: [] } },
    newChat(),
    sent('hi'),
    saved(chat('sess_1'), true),
    text('Wo'),
    { type: 'update', payload: { type: 'thought', text: 'hmm' } },
    text('of!'),
    finished(),
  ])
  assert.equal(openKeyFor(state, 'p1'), 'sess_1')
  assert.equal(lastIn(state, 'sess_1').text, 'Woof!', 'thoughts never end up in the reply')
  assert.equal(lastIn(state, 'sess_1').phase, 'done')
  assert.equal(state.turn, null)
  assert.deepEqual(listFor(state, 'p1').map((c) => c.id), ['sess_1'])
  assert.equal(conversationIdOf('sess_1'), 'sess_1')
})

test('stop marks the reply as stopped and late chunks are ignored', () => {
  const state = run([newChat(), sent('long'), text('1.'), finished('cancelled'), text('late')])
  assert.equal(lastIn(state, DRAFT).phase, 'stopped')
  assert.equal(lastIn(state, DRAFT).text, '1.')
})

test('switching chats mid-reply keeps the reply going in its own chat', () => {
  const state = run([
    { type: 'conversations-listed', payload: { projectId: 'p1', conversations: [chat('old')] } },
    newChat(),
    sent('hi'),
    saved(chat('sess_1', 'p1', '2026-11-20T11:00:00Z'), true),
    { type: 'conversation-shown', payload: { projectId: 'p1', key: 'old' } },
    text('still mine'),
  ])
  assert.equal(openKeyFor(state, 'p1'), 'old')
  assert.equal(lastIn(state, 'sess_1').text, 'still mine')
  assert.deepEqual(messagesIn(state, 'old'), [])
  assert.deepEqual(listFor(state, 'p1').map((c) => c.id), ['sess_1', 'old'], 'newest first')
})

test('each project keeps its own chats and its own open page', () => {
  const state = run([
    newChat('bakery'),
    sent('hello bakery', draftKey('bakery'), 'bakery'),
    text('Yum!'),
    finished(),
    newChat('garden'),
    sent('hello garden', draftKey('garden'), 'garden'),
    text('Bloom!'),
  ])
  assert.deepEqual(messagesIn(state, draftKey('bakery')).map((m) => m.text), ['hello bakery', 'Yum!'])
  assert.deepEqual(messagesIn(state, draftKey('garden')).map((m) => m.text), ['hello garden', 'Bloom!'])
  assert.equal(openKeyFor(state, 'brand-new'), null)
  const ids = [...messagesIn(state, draftKey('bakery')), ...messagesIn(state, draftKey('garden'))].map((m) => m.id)
  assert.equal(new Set(ids).size, ids.length, 'message ids stay unique across projects')
})

test('a reopened chat shows its saved messages, with stopped replies marked', () => {
  const transcript = [
    { role: 'user', text: 'Remember MARMALADE' },
    { role: 'puppy', text: 'Got it!' },
    { role: 'user', text: 'List 200 dogs' },
    { role: 'puppy', text: '1. Rex' },
    { role: 'user', text: 'A story?' }, // stopped before Biscuit said anything
    { role: 'user', text: 'Hi' },
    { role: 'puppy', text: 'Hi!' },
  ]
  const state = run([
    { type: 'conversation-loading', payload: { key: 'old' } },
    { type: 'conversation-loaded', payload: { key: 'old', messages: transcript, stopped: [1, 2], problem: null } },
  ])
  const page = pageFor(state, 'old')
  assert.equal(page.status, 'ready')
  assert.deepEqual(
    page.messages.map((m) => [m.role, m.text, m.phase ?? null]),
    [
      ['user', 'Remember MARMALADE', null],
      ['puppy', 'Got it!', 'done'],
      ['user', 'List 200 dogs', null],
      ['puppy', '1. Rex', 'stopped'],
      ['user', 'A story?', null],
      ['puppy', '', 'stopped'],
      ['user', 'Hi', null],
      ['puppy', 'Hi!', 'done'],
    ],
  )
  assert.equal(state.nextId, 1 + page.messages.length)
  assert.equal(messagesFromTranscript([], [], 5).length, 0)
})

test('loading problems and failures are kept on the chat’s page', () => {
  const state = run([
    { type: 'conversation-loaded', payload: { key: 'gone', messages: [], stopped: [], problem: 'missing' } },
    { type: 'conversation-load-failed', payload: { key: 'broken', error: 'Oops' } },
  ])
  assert.equal(pageFor(state, 'gone').problem, 'missing')
  assert.equal(pageFor(state, 'broken').status, 'failed')
  assert.equal(pageFor(state, 'broken').error, 'Oops')
})

const listed = (projectId, conversations = []) => ({ type: 'conversations-listed', payload: { projectId, conversations } })
const listFailed = (projectId, error) => ({ type: 'conversations-list-failed', payload: { projectId, error } })
const listing = (projectId) => ({ type: 'conversations-listing', payload: { projectId } })

test('a chat list that never arrived is a problem to show (with Try again), not an endless wait', () => {
  const state = run([listFailed('p1', 'Biscuit couldn’t find your saved chats just now.')])
  assert.equal(listProblemFor(state, 'p1'), 'Biscuit couldn’t find your saved chats just now.')
  assert.equal(listFor(state, 'p1'), null, 'no list is invented: "No saved chats yet" would be a lie')
  assert.equal(openKeyFor(state, 'p1'), null, 'no chat is opened behind her back')
  assert.equal(listProblemFor(state, 'p2'), null, 'other projects are unaffected')
})

test('trying again clears the problem while it asks, and a good answer clears it for good', () => {
  const retrying = run([listFailed('p1', 'Oops'), listing('p1')])
  assert.equal(listProblemFor(retrying, 'p1'), null, 'back to "Finding that chat..." while it asks again')
  const recovered = run([listFailed('p1', 'Oops'), listed('p1', [chat('a')])])
  assert.equal(listProblemFor(recovered, 'p1'), null)
  assert.deepEqual(listFor(recovered, 'p1').map((c) => c.id), ['a'])
  const failedAgain = run([listFailed('p1', 'Oops'), listing('p1'), listFailed('p1', 'Still no')])
  assert.equal(listProblemFor(failedAgain, 'p1'), 'Still no')
})

test('a failed list keeps whatever was already there: chats, open page and messages', () => {
  const before = run([listed('p1', [chat('a')]), { type: 'conversation-shown', payload: { projectId: 'p1', key: 'a' } }])
  const after = run([listFailed('p1', 'Oops')], before)
  assert.deepEqual(listFor(after, 'p1'), listFor(before, 'p1'))
  assert.equal(openKeyFor(after, 'p1'), 'a')
})

test('saved chats for a project not yet listed are not invented', () => {
  const state = run([saved(chat('x', 'p9'))])
  assert.equal(listFor(state, 'p9'), null)
})

const activity = (entry) => ({ type: 'activity', payload: { entry } })

test('Biscuit’s Thoughts fill in live, and changed entries replace the old ones', () => {
  const state = run([
    newChat(),
    sent('do it'),
    activity({ id: 'a1', kind: 'thought', at: 't', text: 'Hmm' }),
    activity({ id: 'a2', kind: 'tool', at: 't', title: 'Run: dir', status: 'in_progress' }),
    activity({ id: 'a1', kind: 'thought', at: 't', text: 'Hmm, yes' }),
    activity({ id: 'a2', kind: 'tool', at: 't', title: 'Run: dir', status: 'completed' }),
    { type: 'update', payload: { type: 'tool', id: 'x', title: 'raw tool update' } },
  ])
  const reply = lastIn(state, DRAFT)
  assert.deepEqual(reply.activity.map((e) => [e.id, e.text ?? e.status]), [['a1', 'Hmm, yes'], ['a2', 'completed']])
  assert.equal(reply.text, '', 'activity never ends up in the reply')
})

test('activity after the reply has finished is ignored', () => {
  const state = run([newChat(), sent('hi'), finished(), activity({ id: 'a1', kind: 'thought', text: 'late' })])
  assert.deepEqual(lastIn(state, DRAFT).activity, [])
})

test('a run that failed shows a friendly note, and Code Puppy’s notice leaves the reply', () => {
  const notice = '\n\n\u26a0\ufe0f The agent run failed: model overloaded'
  const state = run([
    newChat(),
    sent('hi'),
    text('Here is the start'),
    text(notice),
    { type: 'turn-finished', payload: { stopReason: 'refusal', failure: { friendly: 'Biscuit hit a snag.', notice } } },
  ])
  const reply = lastIn(state, DRAFT)
  assert.equal(reply.phase, 'failed')
  assert.equal(reply.text, 'Here is the start')
  assert.equal(reply.error, 'Biscuit hit a snag.')
})

test('a reopened chat brings back each reply’s activity and failures', () => {
  const thought = { id: 'r1', kind: 'thought', at: null, text: 'Hmm' }
  const messages = messagesFromTranscript(
    [
      { role: 'user', text: 'hi' },
      { role: 'puppy', text: 'Hello', activity: [thought] },
      { role: 'user', text: 'again' },
      { role: 'puppy', text: '', activity: [], outcome: 'failed', friendlyError: 'Biscuit hit a snag.' },
    ],
    [],
    1,
  )
  assert.deepEqual(messages[1].activity, [thought])
  assert.deepEqual([messages[3].phase, messages[3].error], ['failed', 'Biscuit hit a snag.'])
})

test('failures are shown on the reply', () => {
  const state = run([newChat(), sent('hi'), { type: 'turn-failed', payload: { error: 'boom' } }])
  assert.equal(lastIn(state, DRAFT).phase, 'failed')
  assert.equal(lastIn(state, DRAFT).error, 'boom')
})

test('permission requests queue up and close by id', () => {
  const state = run([
    { type: 'permission-request', payload: { id: 'a' } },
    { type: 'permission-request', payload: { id: 'b' } },
    { type: 'permission-closed', payload: { id: 'a' } },
  ])
  assert.deepEqual(state.permissions, [{ id: 'b' }])
})
