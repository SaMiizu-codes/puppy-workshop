import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chatReducer, draftKey, initialChatState, messagesFromTranscript, pageFor } from '../../src/renderer/src/chat-state.js'

const run = (actions, state = initialChatState) => actions.reduce(chatReducer, state)
const DRAFT = draftKey('p1')
const PICTURE = { key: 1, name: 'cat.png', url: 'data:image/png;base64,AAAA' }

test('pictures show in Alex\u2019s bubble as soon as she sends them, and after reopening', () => {
  const state = run([
    { type: 'new-chat', payload: { projectId: 'p1' } },
    { type: 'user-sent', payload: { projectId: 'p1', key: DRAFT, text: '', pictures: [PICTURE] } },
  ])
  assert.deepEqual(pageFor(state, DRAFT).messages[0].pictures, [PICTURE])
  const plain = run([{ type: 'user-sent', payload: { projectId: 'p1', key: DRAFT, text: 'hi', pictures: [] } }])
  assert.equal('pictures' in pageFor(plain, DRAFT).messages[0], false, 'no pictures, no empty list')

  const saved = [{ role: 'user', text: 'Look', pictures: [{ id: 'a'.repeat(64), url: null }] }, { role: 'puppy', text: 'Green!' }]
  assert.deepEqual(messagesFromTranscript(saved, [], 1)[0].pictures, [{ id: 'a'.repeat(64), url: null }])
})

test('dropped files and folders show in Alex\u2019s bubble as soon as she sends them, and after reopening', () => {
  const dropped = [{ key: 1, name: 'notes.md' }, { key: 2, name: 'designs' }]
  const state = run([
    { type: 'new-chat', payload: { projectId: 'p1' } },
    { type: 'user-sent', payload: { projectId: 'p1', key: DRAFT, text: 'look', dropped } },
  ])
  assert.deepEqual(pageFor(state, DRAFT).messages[0].dropped, dropped)
  const plain = run([{ type: 'user-sent', payload: { projectId: 'p1', key: DRAFT, text: 'hi', dropped: [] } }])
  assert.equal('dropped' in pageFor(plain, DRAFT).messages[0], false, 'nothing dropped, no empty list')
  const saved = [{ role: 'user', text: 'look', dropped: [{ name: 'notes.md' }] }, { role: 'puppy', text: 'Nice notes!' }]
  assert.deepEqual(messagesFromTranscript(saved, [], 1)[0].dropped, [{ name: 'notes.md' }])
})
