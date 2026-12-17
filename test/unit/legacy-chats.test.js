// Chats from the old Workshop: read from their original files (never changed),
// shown read-only with their Thoughts, continued in Code Puppy 1.0 through a copy,
// archived but never deleted; plus rename, archive, delete and search of chats.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ActivityNotebook } from '../../src/main/activity/activity-notebook.js'
import { ChatIndex } from '../../src/main/chat-index.js'
import { FLAVOUR } from '../../src/main/flavour.js'
import { Conversations, Problems } from '../../src/main/conversations.js'
import { importName, LegacyChats, readOldDropped, transcriptOfEnvelope, withoutOldMap } from '../../src/main/legacy/legacy-chats.js'
import { ConversationEvents } from '../../src/shared/channels.js'
import { FakePuppy } from '../helpers/fake-puppy.js'
import { LEGACY_PROMPTS, writeLegacyChat } from '../helpers/legacy-chat.js'

const quietLog = { warn: () => {} }
let root
let dataDir
let project
let legacyId
let originals
let puppy
let conversations
const hashes = () => originals.map((file) => createHash('sha256').update(readFileSync(file)).digest('hex'))
const autosaves = () => path.join(root, 'engine-cache', 'autosaves')

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'workshop-legacy-unit-'))
  dataDir = path.join(root, 'workshop')
  project = path.join(root, 'Bakery')
  mkdirSync(project, { recursive: true })
  ;({ id: legacyId, files: originals } = writeLegacyChat(dataDir, { project }))
  puppy = new FakePuppy()
  conversations = new Conversations({
    puppy,
    projects: { has: (id) => id === 'bakery' },
    index: new ChatIndex({ file: path.join(dataDir, 'conversations.json'), log: quietLog }),
    notebook: new ActivityNotebook({ dir: path.join(dataDir, 'activity'), log: quietLog }),
    legacy: new LegacyChats({ dataDir }),
    legacyAutosaves: autosaves(),
    folderOf: () => project,
    log: quietLog,
    now: () => new Date('2026-12-12T12:00:00Z'),
  })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

test('an envelope reads back like 0.0.x replayed it: prompts, words, thinking and tools; old drops split off', () => {
  const transcript = new LegacyChats({ dataDir }).transcript(legacyId)
  assert.deepEqual(transcript, [
    { role: 'user', text: LEGACY_PROMPTS[0] },
    { role: 'puppy', text: 'There are **three** cookies left.', activity: [{ kind: 'thought', text: 'Counting the jar.' }, { kind: 'tool', title: 'list_files' }] },
    { role: 'user', text: LEGACY_PROMPTS[1], dropped: [{ name: 'recipe.md' }] },
    { role: 'puppy', text: 'Lovely recipe.', activity: [{ kind: 'thought', text: 'Reading the recipe.' }] },
  ])
  assert.deepEqual(transcriptOfEnvelope({ encoding: 'something-else', messages: [] }), [])
  assert.deepEqual(readOldDropped("hi\n\n<context uri='file:///C:/a/b.txt'>\ntext\n</context>"), { text: 'hi', dropped: [{ name: 'b.txt' }] })
  if (FLAVOUR.oldWorkshop) {
    const { mapOpenings, messageLabel } = FLAVOUR.oldWorkshop
    assert.deepEqual(withoutOldMap(`${mapOpenings[1]}\nnote${messageLabel}hello`), { text: 'hello', hadMap: true })
  }
  assert.deepEqual(withoutOldMap('plain'), { text: 'plain', hadMap: false })
  assert.equal(new LegacyChats({ dataDir }).has('../../etc'), false, 'only real old chat ids')
})

test('opening one shows it read-only, with its Thoughts, without Code Puppy, and changes nothing', async () => {
  const listed = conversations.list('bakery')
  assert.equal(listed[0].legacy, true)
  const { messages, problem } = await conversations.open('bakery', legacyId)
  assert.equal(problem, Problems.LEGACY)
  assert.deepEqual(messages.filter((m) => m.role === 'user').map((m) => m.text), LEGACY_PROMPTS)
  const second = messages.filter((m) => m.role === 'puppy')[1]
  assert.deepEqual(second.activity.map((a) => [a.kind, a.text ?? a.title]), [['thought', 'Reading the recipe.'], ['tool', 'Opened recipe.md (old Workshop step)']], 'notebook steps kept, thoughts filled in')
  assert.equal(puppy.sent.length + puppy.live.size, 0, 'Code Puppy wasn\u2019t involved')
  await assert.rejects(conversations.send('bakery', legacyId, 'more?'), /old Workshop, so it can only be read/)
  assert.equal(puppy.sent.length, 0)
  await assert.rejects(conversations.remove('bakery', legacyId), /archived, not deleted/)
  const before = hashes()
  await conversations.archive('bakery', legacyId, true)
  assert.equal(conversations.list('bakery').length, 0, 'archived chats are hidden')
  assert.equal(conversations.list('bakery', { archived: true })[0].archived, true)
  assert.deepEqual(hashes(), before)
})

test('continuing hands Code Puppy a byte-identical copy plus a meta file; the original is untouched; Thoughts stay', async () => {
  const before = hashes()
  puppy.importFrom = () => new LegacyChats({ dataDir }).transcript(legacyId).map((e) => (e.dropped ? { ...e, text: `${e.text}\n\n[Referenced resource: recipe.md (file:///C:/Recipes/recipe.md)]` } : e))
  const events = []
  conversations.on(ConversationEvents.SAVED, (event) => events.push(event))
  const { problem, messages } = await conversations.continueLegacy('bakery', legacyId)
  assert.equal(problem, null)
  const copy = path.join(autosaves(), `${importName(legacyId)}.json`)
  assert.ok(readFileSync(copy).equals(readFileSync(originals[0])), 'the copy is byte for byte')
  const meta = readFileSync(path.join(autosaves(), `${importName(legacyId)}_meta.json`))
  assert.notEqual(meta[0], 0xef, 'no byte-order mark')
  assert.equal(JSON.parse(meta).scope_key, realpathSync.native(project), 'the real folder (never a Windows short name)')
  assert.deepEqual(puppy.managed, [['import', importName(legacyId), project]])
  assert.equal(events[0].conversation.importedAs, `imported-${importName(legacyId)}`)
  assert.deepEqual(hashes(), before, 'originals byte-identical')
  assert.ok(existsSync(originals[0]))
  const biscuit = messages.filter((m) => m.role === 'puppy')[1]
  assert.deepEqual(messages.find((m) => m.role === 'user' && m.dropped)?.dropped, [{ name: 'recipe.md' }])
  assert.ok(biscuit.activity.some((a) => a.title === 'Opened recipe.md (old Workshop step)'), 'Thoughts carried over')

  await conversations.send('bakery', legacyId, 'and now?')
  assert.equal(puppy.sent[0].id, `imported-${importName(legacyId)}`, 'new messages go to the continuation')
  assert.equal(new ActivityNotebook({ dir: path.join(dataDir, 'activity'), log: quietLog }).turns(legacyId).length, 3, 'its notebook carries on')
  await conversations.continueLegacy('bakery', legacyId)
  assert.equal(puppy.managed.filter(([kind]) => kind === 'import').length, 1, 'only ever imported once')
})

test('native chats: rename, archive and delete reach Code Puppy; search finds titles and words', async () => {
  const { conversationId } = await conversations.send('bakery', null, 'peanut butter cookies')
  const renamed = await conversations.rename('bakery', conversationId, '  Baking plans  ')
  assert.equal(renamed.conversation.title, 'Baking plans')
  await conversations.archive('bakery', conversationId, true)
  await conversations.archive('bakery', conversationId, false)
  assert.deepEqual((await conversations.search('bakery', 'PEANUT')).map((c) => c.id), [conversationId], 'by words')
  assert.deepEqual((await conversations.search('bakery', 'old cookie')).map((c) => c.id), [legacyId], 'by title')
  const removed = []
  conversations.on(ConversationEvents.REMOVED, (event) => removed.push(event))
  await conversations.remove('bakery', conversationId)
  assert.deepEqual(puppy.managed, [
    ['rename', conversationId, 'Baking plans'],
    ['archive', conversationId, true],
    ['archive', conversationId, false],
    ['delete', conversationId],
  ])
  assert.deepEqual(removed, [{ projectId: 'bakery', conversationId }])
  assert.equal(conversations.list('bakery').some((c) => c.id === conversationId), false)
  await assert.rejects(conversations.rename('bakery', legacyId, '   '), /needs a name/)
})
