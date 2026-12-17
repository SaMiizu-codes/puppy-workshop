// Copying a reply or a whole chat, with or without Biscuit's Thoughts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conversationText, replyText, thoughtsText } from '../../src/renderer/src/conversation-text.js'

const reply = {
  role: 'puppy',
  phase: 'done',
  text: 'Three cookies.\n',
  activity: [
    { kind: 'thought', text: 'Counting.' },
    { kind: 'tool', title: 'list_files' },
    { kind: 'permission', title: 'Write a.txt', answerLabel: 'Deny' },
    { kind: 'thought', text: null, unsaved: true },
  ],
}

test('a reply: its words, or its Thoughts first and then its words', () => {
  assert.equal(replyText(reply), 'Three cookies.')
  assert.equal(thoughtsText(reply), '(thinking) Counting.\n(step) list_files\n(asked) Write a.txt \u2192 Deny')
  assert.equal(replyText(reply, { thoughts: true, puppyName: 'Biscuit' }), 'Biscuit\u2019s Thoughts:\n(thinking) Counting.\n(step) list_files\n(asked) Write a.txt \u2192 Deny\n\nThree cookies.')
  assert.equal(replyText({ text: 'hi', activity: [] }, { thoughts: true }), 'hi', 'no empty heading')
})

test('a whole chat, oldest first, with pictures, drops, stops and failures noted', () => {
  const messages = [
    { role: 'user', text: 'How many?', pictures: [{ id: 'p' }], dropped: [{ name: 'jar.txt' }] },
    reply,
    { role: 'user', text: 'Again' },
    { role: 'puppy', phase: 'failed', text: '', error: 'usage limit', activity: [] },
  ]
  assert.equal(
    conversationText(messages, { title: 'Cookies', puppyName: 'Biscuit' }),
    '# Cookies\n\nYou:\nHow many?\n[picture]\n[dropped: jar.txt]\n\nBiscuit:\nThree cookies.\n\nYou:\nAgain\n\nBiscuit:\n\n(didn\u2019t finish: usage limit)',
  )
  assert.match(conversationText(messages, { thoughts: true, puppyName: 'Nils' }), /Nils:\nNils\u2019 Thoughts:\n\(thinking\) Counting\./)
})
