// Pictures and Code Puppy's model, through Conversations (Code Puppy pretend).
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, unlinkSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ActivityNotebook } from '../../src/main/activity/activity-notebook.js'
import { pictureIdsOf } from '../../src/main/activity/restore.js'
import { ChatIndex } from '../../src/main/chat-index.js'
import { ConversationError, Conversations, PICTURES_TITLE } from '../../src/main/conversations.js'
import { PictureStore } from '../../src/main/pictures/picture-store.js'
import { ConversationEvents } from '../../src/shared/channels.js'
import { Delivery } from '../../src/shared/delivery.js'
import { PICTURE_ONLY_TEXT } from '../../src/shared/pictures.js'
import { FakePuppy } from '../helpers/fake-puppy.js'

const quietLog = { warn: () => {} }
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7])
const PNG_ID = createHash('sha256').update(PNG).digest('hex')
const pngUrl = `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`

let root
let puppy
let notebook
let conversations
const projects = { has: (id) => ['bakery', 'garden'].includes(id) }
const build = () =>
  new Conversations({
    puppy,
    projects,
    log: quietLog,
    index: new ChatIndex({ file: path.join(root, 'conversations.json'), log: quietLog }),
    notebook,
    pictures: new PictureStore({ dir: path.join(root, 'pictures') }),
    now: () => new Date('2026-11-29T12:00:00Z'),
  })

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'workshop-convo-pictures-'))
  puppy = new FakePuppy()
  notebook = new ActivityNotebook({ dir: path.join(root, 'activity'), log: quietLog })
  conversations = build()
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

test('pictures go to Code Puppy as checked data, and come back when the chat is reopened', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'What colour is this?', { pictures: [PNG] })
  assert.deepEqual(puppy.sent[0].pictures, [{ mimeType: 'image/png', data: Buffer.from(PNG).toString('base64') }])
  assert.deepEqual(notebook.turns(conversationId)[0].pictures, [PNG_ID], 'the page remembers which, not the picture itself')

  puppy.restart()
  const { messages } = await build().open('bakery', conversationId)
  assert.deepEqual(messages[0], { role: 'user', text: 'What colour is this?', pictures: [{ id: PNG_ID, url: pngUrl }] })
})

test('a message that is only pictures still has words for Code Puppy\u2019s history, never shown', async () => {
  const events = []
  conversations.on(ConversationEvents.SAVED, (event) => events.push(event))
  const { conversationId } = await conversations.send('bakery', null, '', { pictures: [PNG, PNG] })
  assert.equal(puppy.sent[0].text, PICTURE_ONLY_TEXT)
  assert.equal(events[0].conversation.title, PICTURES_TITLE)
  puppy.restart()
  const [mine] = (await build().open('bakery', conversationId)).messages
  assert.equal(mine.text, '')
  assert.equal(mine.pictures.length, 2)
})

test('a kept picture that has gone missing shows as gone, and the words stay', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'Look', { pictures: [PNG] })
  unlinkSync(path.join(root, 'pictures', `${PNG_ID}.png`))
  puppy.restart()
  const [mine] = (await build().open('bakery', conversationId)).messages
  assert.deepEqual(mine, { role: 'user', text: 'Look', pictures: [{ id: PNG_ID, url: null }] })
})

test('a picture that isn\u2019t one is refused before anything starts or reaches Code Puppy', async () => {
  const fake = new TextEncoder().encode('<svg onload="alert(1)"/>')
  await assert.rejects(conversations.send('bakery', null, 'hi', { pictures: [fake] }), (error) => {
    assert.match(error.message, /isn.t a PNG, JPEG, GIF or WebP/)
    assert.equal(error.delivery, Delivery.NOT_SUBMITTED)
    return true
  })
  assert.deepEqual(puppy.sent, [])
  assert.deepEqual(conversations.list('bakery'), [])
})

test('damaged notebook picture lists are ignored, never turned into paths', () => {
  assert.deepEqual(pictureIdsOf({ pictures: [PNG_ID] }), [PNG_ID])
  assert.deepEqual(pictureIdsOf({ pictures: ['../../etc/passwd'] }), [])
  assert.deepEqual(pictureIdsOf({ pictures: 'nope' }), [])
  assert.deepEqual(pictureIdsOf(null), [])
})

test('the model is Code Puppy\u2019s global setting, switched natively (from a chat, or before one starts)', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'hello')
  const switched = await conversations.setModel('bakery', conversationId, 'model-b')
  assert.equal(switched.current, 'model-b')
  await conversations.setModel('bakery', null, 'model-a')
  assert.deepEqual(puppy.applied, [
    { sessionId: conversationId, setting: 'model', value: 'model-b' },
    { sessionId: null, setting: 'model', value: 'model-a' },
  ])
  assert.equal((await conversations.models()).global, true)
  assert.equal(conversations.list('bakery')[0].model, undefined, 'never saved per chat: Code Puppy keeps it')
})

test('a model Code Puppy refuses is reported in plain words; another project\u2019s chat is refused', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'hello')
  await assert.rejects(conversations.setModel('bakery', conversationId, 'made-up'), /couldn.t switch to made-up: Unknown model/)
  await assert.rejects(conversations.setModel('garden', conversationId, 'model-a'), ConversationError)
  await assert.rejects(conversations.setModel('bakery', null, null), /Pick a model/)
  assert.equal(puppy.applied.length, 0)
})
