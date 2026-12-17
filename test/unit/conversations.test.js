import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ConversationEvents, PuppyEvents } from '../../src/shared/channels.js'
import { ActivityNotebook } from '../../src/main/activity/activity-notebook.js'
import { ChatIndex } from '../../src/main/chat-index.js'
import { ConversationError, Conversations, Problems } from '../../src/main/conversations.js'
import { Delivery } from '../../src/shared/delivery.js'
import { FakePuppy } from '../helpers/fake-puppy.js'

const quietLog = { warn: () => {} }
const thought = (text) => [PuppyEvents.UPDATE, { type: 'thought', text }]

let root
let puppy
let conversations
const projects = { has: (id) => ['bakery', 'garden'].includes(id) }
const build = () =>
  new Conversations({
    puppy,
    projects,
    log: quietLog,
    index: new ChatIndex({ file: path.join(root, 'conversations.json'), log: quietLog }),
    notebook: new ActivityNotebook({ dir: path.join(root, 'activity'), log: quietLog }),
    now: () => new Date('2026-11-20T12:00:00Z'),
  })

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'workshop-convos-'))
  puppy = new FakePuppy()
  conversations = build()
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

test('the first message starts a titled chat; later ones continue it', async () => {
  const events = []
  conversations.on(ConversationEvents.SAVED, (event) => events.push(event))
  const first = await conversations.send('bakery', null, 'Soup ideas please')
  await conversations.send('bakery', first.conversationId, 'More soups')
  const [chat] = conversations.list('bakery')
  assert.equal(chat.title, 'Soup ideas please')
  assert.equal(chat.turns, 2)
  assert.deepEqual(events.map((e) => e.isNew), [true, false, false])
  assert.deepEqual(puppy.sent.map((s) => s.id), [first.conversationId, first.conversationId])
})

test('slash commands are Code Puppy\u2019s own and go through exactly as typed', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'hello')
  await conversations.send('bakery', conversationId, '/compact')
  await conversations.send('bakery', null, '/permissions auto')
  assert.deepEqual(puppy.sent.map((s) => s.text), ['hello', '/compact', '/permissions auto'])
})

test('a failed slash command shows Code Puppy\u2019s words in the details, not as reply text to strip', async () => {
  puppy.outcome = { stopReason: 'refusal', failureNotice: 'Unknown command: /oops', command: '/oops' }
  const result = await conversations.send('bakery', null, '/oops')
  assert.equal(result.failure.detail, 'Unknown command: /oops')
  assert.equal(result.failure.notice, '', 'nothing streamed to strip from the reply')
})

test('projects never see each other’s chats', async () => {
  const soup = await conversations.send('bakery', null, 'Soup')
  await conversations.send('garden', null, 'Flowers')
  assert.deepEqual(conversations.list('bakery').map((c) => c.title), ['Soup'])
  assert.deepEqual(conversations.list('garden').map((c) => c.title), ['Flowers'])
  await assert.rejects(conversations.open('garden', soup.conversationId), ConversationError)
  await assert.rejects(conversations.send('garden', soup.conversationId, 'sneaky'), ConversationError)
  await assert.rejects(conversations.open('bakery', 'sess_not_in_the_index'), ConversationError)
  assert.throws(() => conversations.list('gone'), ConversationError)
})

test('after an app restart, chats reopen with their messages and can carry on', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'Remember MARMALADE')
  puppy.restart()
  conversations = build() // fresh app: index re-read from disk
  const opened = await conversations.open('bakery', conversationId)
  assert.equal(opened.problem, null)
  assert.deepEqual(opened.messages.map((m) => m.text), ['Remember MARMALADE', 're: Remember MARMALADE'])
  await conversations.send('bakery', conversationId, 'What was it?')
  assert.equal(puppy.sent.at(-1).id, conversationId)
})

test('sending into a chat after Code Puppy restarts re-opens it first', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'hi')
  puppy.restart()
  await conversations.send('bakery', conversationId, 'still there?')
  assert.equal(puppy.sent.at(-1).id, conversationId)
})

test('a chat whose saved pages vanished is read-only and nothing is overwritten', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'hi')
  puppy.saved.delete(conversationId)
  puppy.restart()
  const opened = await conversations.open('bakery', conversationId)
  assert.equal(opened.problem, Problems.MISSING)
  const sentBefore = puppy.sent.length
  await assert.rejects(conversations.send('bakery', conversationId, 'hello?'), /can only be read/)
  assert.equal(puppy.sent.length, sentBefore, 'nothing was sent into the damaged chat')
  assert.equal(conversations.list('bakery').length, 1, 'the chat is still listed')
})

test('a chat closed before its first reply was saved can carry on', async () => {
  puppy.stopBeforeDelivery = true
  const { conversationId } = await conversations.send('bakery', null, 'hi')
  assert.equal(conversations.list('bakery')[0].turns, 0, 'an undelivered message is not counted')
  puppy.stopBeforeDelivery = false
  puppy.restart()
  const opened = await conversations.open('bakery', conversationId)
  assert.equal(opened.problem, Problems.INTERRUPTED)
  await conversations.send('bakery', conversationId, 'hi again')
  assert.equal(puppy.sent.at(-1).id, conversationId)
})

test('stopped turns are remembered for when the chat is reopened', async () => {
  puppy.sendMessage = async function (text, options) {
    const result = await FakePuppy.prototype.sendMessage.call(this, text, options)
    return { ...result, stopReason: 'cancelled' }
  }
  const { conversationId } = await conversations.send('bakery', null, 'long list please')
  const opened = await conversations.open('bakery', conversationId)
  assert.deepEqual(opened.conversation.stopped, [0])
})

test('open failures become a friendly message', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'hi')
  puppy.failOpen = true
  await assert.rejects(conversations.open('bakery', conversationId), /couldn’t be opened/)
})

// ---------- Biscuit's Thoughts ----------

const tool = (fields) => [PuppyEvents.UPDATE, { type: 'tool', ...fields }]
const notebookFile = (id) => JSON.parse(readFileSync(path.join(root, 'activity', `${id}.json`), 'utf8'))

test('activity is passed on live, in the order it happens', async () => {
  const live = []
  conversations.on(ConversationEvents.ACTIVITY, ({ entry }) => live.push([entry.kind, entry.text ?? entry.status]))
  puppy.script = [
    thought('Hmm, '),
    thought('soup.'),
    tool({ id: 't1', title: 'Read recipes', status: 'in_progress' }),
    tool({ id: 't1', status: 'completed' }),
    thought('Done.'),
  ]
  await conversations.send('bakery', null, 'Soup ideas')
  assert.deepEqual(live, [
    ['thought', 'Hmm, '],
    ['thought', 'Hmm, soup.'],
    ['tool', 'in_progress'],
    ['tool', 'completed'],
    ['thought', 'Done.'],
  ])
  assert.equal(puppy.listenerCount(PuppyEvents.UPDATE), 0, 'stops listening when the turn ends')
})

test('the notebook keeps no thinking text and no messages, only lightweight activity', async () => {
  puppy.script = [thought('My secret plan'), tool({ id: 't1', title: 'Run: dir', command: 'dir', status: 'completed' })]
  const { conversationId } = await conversations.send('bakery', null, 'MARMALADE is the word')
  const saved = JSON.stringify(notebookFile(conversationId))
  assert.ok(!saved.includes('My secret plan'), 'thinking notes stay in Code Puppy’s own save')
  assert.ok(!saved.includes('MARMALADE'), 'messages are never copied')
  assert.ok(saved.includes('"chars":14'), 'only a placeholder marks the note')
  assert.ok(saved.includes('Run: dir'))
})

test('after a restart, thinking notes come back from Code Puppy and the rest from the notebook, in order', async () => {
  puppy.script = [
    thought('First idea.'),
    tool({ id: 't1', title: 'Run: dir', command: 'dir', status: 'in_progress' }),
    tool({ id: 't1', status: 'failed', problem: 'Access denied' }),
    thought('Second idea.'),
  ]
  const { conversationId } = await conversations.send('bakery', null, 'Look around')
  puppy.restart()
  conversations = build()
  const { messages } = await conversations.open('bakery', conversationId)
  const activity = messages[1].activity
  assert.deepEqual(
    activity.map((e) => [e.kind, e.text ?? e.status]),
    [['thought', 'First idea.'], ['tool', 'failed'], ['thought', 'Second idea.']],
  )
  assert.equal(activity[1].problem, 'Access denied')
  assert.equal(activity[0].at, '2026-11-20T12:00:00.000Z', 'times come back too')
  assert.equal(new Set(activity.map((e) => e.id)).size, 3, 'every entry has its own id')
})

test('a stopped reply keeps its thinking notes, with Stop noted after them', async () => {
  puppy.outcome = { stopReason: 'cancelled' }
  puppy.script = [thought('Counting dogs...')]
  const live = []
  conversations.on(ConversationEvents.ACTIVITY, ({ entry }) => live.push(entry.kind))
  const { conversationId } = await conversations.send('bakery', null, 'List 200 dogs')
  assert.deepEqual(live, ['thought', 'stopped'])
  puppy.restart()
  conversations = build()
  const { messages } = await conversations.open('bakery', conversationId)
  assert.deepEqual(messages[1].activity.map((e) => [e.kind, e.text ?? null]), [['thought', 'Counting dogs...'], ['stopped', null]])
})

test('a failed run is explained in plain words, keeps the technical text, and survives a restart', async () => {
  puppy.outcome = { stopReason: 'refusal', failureNotice: 'status_code: 529, overloaded_error' }
  const live = []
  conversations.on(ConversationEvents.ACTIVITY, ({ entry }) => live.push(entry))
  const result = await conversations.send('bakery', null, 'hi')
  assert.match(result.failure.friendly, /didn.t answer properly just now/)
  assert.equal(result.failure.detail, 'status_code: 529, overloaded_error')
  assert.match(live.at(-1).text, /Code Puppy said: .*overloaded/)
  puppy.restart()
  conversations = build()
  const { messages } = await conversations.open('bakery', result.conversationId)
  assert.equal(messages[1].outcome, 'failed')
  assert.equal(messages[1].friendlyError, result.failure.friendly)
  assert.equal(messages[1].errorDetail, 'status_code: 529, overloaded_error', 'details still available after reopening')
  assert.equal(messages[1].activity.at(-1).kind, 'error')
})

test('a failure with no notice still says something honest', async () => {
  puppy.outcome = { stopReason: 'refusal', failureNotice: '' }
  const live = []
  conversations.on(ConversationEvents.ACTIVITY, ({ entry }) => live.push(entry))
  await conversations.send('bakery', null, 'hi')
  assert.match(live.at(-1).text, /without saying why/)
})

test('errors are recorded, but only turns Code Puppy received get a notebook page', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'hi')
  const fail = (delivered) => {
    puppy.sendMessage = async () => {
      throw Object.assign(new Error('connection dropped'), delivered ? { delivered: true } : {})
    }
  }
  const live = []
  conversations.on(ConversationEvents.ACTIVITY, ({ entry }) => live.push(entry))
  fail(false)
  await assert.rejects(conversations.send('bakery', conversationId, 'one'), /connection dropped/)
  assert.match(live.at(-1).text, /connection dropped\nCode Puppy status: ready/)
  assert.equal(notebookFile(conversationId).turns.length, 1, 'never delivered: no page')
  fail(true)
  await assert.rejects(conversations.send('bakery', conversationId, 'two'), /connection dropped/)
  assert.equal(notebookFile(conversationId).turns.at(-1).outcome, 'failed')
})

test('permission questions and answers are recorded', async () => {
  puppy.script = [
    [PuppyEvents.PERMISSION_REQUEST, { id: 'p1', title: 'Edit soup.txt', detail: 'C:/soup.txt\nmore lines' }],
    [PuppyEvents.PERMISSION_CLOSED, { id: 'p1', answer: 'declined', label: 'Reject' }],
  ]
  const { conversationId } = await conversations.send('bakery', null, 'Fix the soup')
  const [entry] = notebookFile(conversationId).turns[0].entries
  assert.deepEqual([entry.kind, entry.title, entry.detail, entry.answer, entry.answerLabel], [
    'permission',
    'Edit soup.txt',
    'C:/soup.txt',
    'declined',
    'Reject',
  ])
})

test('a broken notebook never breaks the chat', async () => {
  const brokenNotebook = { addTurn: () => { throw new Error('disk full') }, turns: () => { throw new Error('nope') } }
  conversations = new Conversations({
    puppy,
    projects,
    log: quietLog,
    index: new ChatIndex({ file: path.join(root, 'conversations.json'), log: quietLog }),
    notebook: brokenNotebook,
  })
  const { conversationId } = await conversations.send('bakery', null, 'hi')
  const { messages } = await conversations.open('bakery', conversationId)
  assert.equal(messages[1].text, 're: hi')
})

// ---------- new chats start in the right folder ----------

class PlacementError extends ConversationError {}

/** A placement that logs which project it got ready for, and can refuse. */
function placementLog() {
  const log = { prepared: [], refuse: null }
  log.placement = {
    prepare: async (projectId) => {
      log.prepared.push(projectId)
      if (log.refuse) throw new PlacementError(log.refuse)
    },
  }
  conversations = new Conversations({
    puppy,
    projects,
    placement: log.placement,
    log: quietLog,
    index: new ChatIndex({ file: path.join(root, 'conversations.json'), log: quietLog }),
    notebook: new ActivityNotebook({ dir: path.join(root, 'activity'), log: quietLog }),
  })
  return log
}

test('opening or sending gets Biscuit ready for THAT project first', async () => {
  const log = placementLog()
  const { conversationId } = await conversations.send('bakery', null, 'hi')
  await conversations.open('bakery', conversationId)
  assert.deepEqual(log.prepared, ['bakery', 'bakery'])
})

test('if Biscuit can\u2019t get ready for the project, the user is told why and nothing is sent', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'hi')
  const log = placementLog()
  log.refuse = 'Biscuit is still busy with a reply somewhere else.'
  await assert.rejects(conversations.open('bakery', conversationId), /still busy/)
  await assert.rejects(
    conversations.send('bakery', conversationId, 'again'),
    (error) => /still busy/.test(error.message) && error.delivery === Delivery.NOT_SUBMITTED,
  )
  assert.deepEqual(puppy.sent.map((sent) => sent.text), ['hi'], 'nothing more reached Code Puppy')
})
