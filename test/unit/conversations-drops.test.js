// Dropped files and folders and Code Puppy's agent, through the chat index
// and Conversations (Code Puppy pretend; real disposable folders). Native
// behaviour: dropped items go as `@path` lines Code Puppy's own tools read,
// with no Workshop-specific restrictions; the agent is Code Puppy's global
// setting, switched with its own `/agent` command.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { ActivityNotebook } from '../../src/main/activity/activity-notebook.js'
import { ChatIndex, MAX_REMEMBERED_DROPS } from '../../src/main/chat-index.js'
import { Conversations, DROPS_TITLE } from '../../src/main/conversations.js'
import { ConversationEvents } from '../../src/shared/channels.js'
import { Delivery } from '../../src/shared/delivery.js'
import { DROP_ONLY_TEXT } from '../../src/shared/drops.js'
import { disposableProject } from '../helpers/disposable-project.js'
import { FakePuppy } from '../helpers/fake-puppy.js'

const quietLog = { warn: () => {} }
let place
let real // the scratch folder's real (long) path
let puppy
let notebook
let indexFile
let conversations
const projects = { has: (id) => ['bakery', 'garden'].includes(id) }
const build = () =>
  new Conversations({
    puppy,
    projects,
    log: quietLog,
    index: new ChatIndex({ file: indexFile, log: quietLog }),
    notebook,
    now: () => new Date('2026-12-04T12:00:00Z'),
  })
const realOf = (...parts) => path.join(real, ...parts)

beforeEach(() => {
  place = disposableProject()
  real = realpathSync.native(place.scratch)
  place.put('notes.txt', 'Remember the cookies.\n')
  indexFile = path.join(place.scratch, 'workshop', 'conversations.json')
  puppy = new FakePuppy()
  notebook = new ActivityNotebook({ dir: path.join(place.scratch, 'workshop', 'activity'), log: quietLog })
  conversations = build()
})
afterEach(() => place.cleanup())

test('the chat index keeps each chat\u2019s agent beside its model, and what was dropped into it, once each', () => {
  const index = new ChatIndex({ file: indexFile, log: quietLog })
  const chat = index.start({ id: 's1', projectId: 'bakery', firstMessage: 'hi', model: 'model-b', agent: 'planning-agent' })
  assert.equal(chat.agent, 'planning-agent')
  assert.equal(index.setAgent('s1', null).agent, undefined, 'back to the default: no key at all')
  assert.equal(index.get('s1').model, 'model-b', 'the model is untouched')
  index.addDropped('s1', [{ path: 'C:\\Work\\a.md', kind: 'file' }, { path: 'C:\\Work\\designs', kind: 'folder' }])
  index.addDropped('s1', [{ path: 'c:\\work\\A.md', kind: 'file' }, { path: 'relative.md' }, { path: 'C:\\Work\\b.md', kind: 'file' }])
  assert.deepEqual(new ChatIndex({ file: indexFile, log: quietLog }).get('s1').dropped, [
    { path: 'C:\\Work\\a.md', kind: 'file' },
    { path: 'C:\\Work\\designs', kind: 'folder' },
    { path: 'C:\\Work\\b.md', kind: 'file' },
  ])
  index.addDropped('s1', Array.from({ length: MAX_REMEMBERED_DROPS + 5 }, (_, i) => ({ path: `C:\\Many\\${i}`, kind: 'file' })))
  const kept = index.get('s1').dropped
  assert.equal(kept.length, MAX_REMEMBERED_DROPS)
  assert.equal(kept.at(-1).path, `C:\\Many\\${MAX_REMEMBERED_DROPS + 4}`, 'the newest are kept')
  assert.equal(index.addDropped('nope', []), null)
})

test('dropped files and folders go by path, the native way, wherever the chat is', async () => {
  await conversations.send('bakery', null, 'Have a look', { drops: [place.at('notes.txt'), place.outside] })
  const notes = realOf("Biscuit's Project", 'notes.txt')
  const folder = realOf("Biscuit's Project-evil")
  assert.deepEqual(puppy.sent[0].blocks, [{ path: notes }, { path: folder }])
  assert.deepEqual(JSON.parse(readFileSync(indexFile, 'utf8')).conversations[0].dropped, [{ path: notes, kind: 'file' }, { path: folder, kind: 'folder' }])

  // General chat (no project folder) is no different: Code Puppy's own permissions decide.
  puppy.placement = { cwd: null, allowTools: true, place: null }
  await conversations.send('bakery', null, 'And this', { drops: [place.outside] })
  assert.deepEqual(puppy.sent[1].blocks, [{ path: folder }])
})

test('reopened, a message shows what she typed and the names of what she dropped', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'Look', { drops: [place.at('notes.txt')] })
  const { conversationId: onlyDrops } = await conversations.send('bakery', null, '', { drops: [place.outside] })
  assert.equal(puppy.sent[1].text, DROP_ONLY_TEXT)
  puppy.restart()
  const [mine] = (await build().open('bakery', conversationId)).messages
  assert.deepEqual(mine, { role: 'user', text: 'Look', dropped: [{ name: 'notes.txt' }] })
  const [alone] = (await build().open('bakery', onlyDrops)).messages
  assert.deepEqual(alone, { role: 'user', text: '', dropped: [{ name: "Biscuit's Project-evil" }] }, 'the filler words never show')
})

test('a chat that starts with only dropped items is named for them', async () => {
  const events = []
  conversations.on(ConversationEvents.SAVED, (event) => events.push(event))
  await conversations.send('bakery', null, '', { drops: [place.at('notes.txt')] })
  assert.equal(events[0].conversation.title, DROPS_TITLE)
})

test('a drop that doesn\u2019t exist stops the whole message, before any chat starts; dotfiles are not special', async () => {
  const events = []
  conversations.on(ConversationEvents.SAVED, (event) => events.push(event))
  await assert.rejects(conversations.send('bakery', null, 'Look', { drops: [place.at('notes.txt'), place.at('gone.txt')] }), (error) => {
    assert.match(error.message, /gone\.txt.*couldn.t be found/)
    return error.delivery === Delivery.NOT_SUBMITTED
  })
  assert.equal(puppy.sent.length, 0)
  assert.equal(events.length, 0, 'no chat was started')
  place.put('.env', 'TOKEN=1\n')
  await conversations.send('bakery', null, 'Look', { drops: [place.at('.env')] })
  assert.equal(puppy.sent.length, 1, 'no Workshop-only privacy rules: Code Puppy decides')
})

test('the agent is Code Puppy\u2019s global setting, switched natively from any chat or a new one', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'Plan it')
  const switched = await conversations.setAgent('bakery', conversationId, 'planning-agent')
  assert.equal(switched.current, 'planning-agent')
  await conversations.setAgent('bakery', null, 'code-puppy') // no chat open yet
  assert.deepEqual(puppy.applied, [
    { sessionId: conversationId, setting: 'agent', value: 'planning-agent' },
    { sessionId: null, setting: 'agent', value: 'code-puppy' },
  ])
  const agents = await conversations.agents()
  assert.equal(agents.global, true)
})

test('an agent Code Puppy refuses is reported in plain words; another project\u2019s chat is refused', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'hi')
  await assert.rejects(conversations.setAgent('bakery', conversationId, 'made-up-agent'), /couldn.t switch to that agent: Unknown agent/)
  await assert.rejects(conversations.setAgent('garden', conversationId, 'code-puppy'), /couldn.t be found in this project/)
  await assert.rejects(conversations.setAgent('bakery', null, ''), /Pick an agent/)
  assert.equal(puppy.applied.length, 0)
})
