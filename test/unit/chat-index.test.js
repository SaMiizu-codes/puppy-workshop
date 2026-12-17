import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ChatIndex, MAX_TITLE_CHARS, titleFrom } from '../../src/main/chat-index.js'

let root
let file
let clock
const quietLog = { warn: () => {} }
const openIndex = () => new ChatIndex({ file, log: quietLog, now: () => new Date(clock) })
const tick = (minutes = 1) => {
  clock += minutes * 60_000
}

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'workshop-chats-'))
  file = path.join(root, 'app-data', 'conversations.json')
  clock = Date.parse('2026-11-20T10:00:00Z')
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

test('titles come from the first message: one tidy line, cut at a word', () => {
  assert.equal(titleFrom('  Help me   plan\nthe menu  '), 'Help me plan the menu')
  const long = titleFrom('Could you help me brainstorm a cozy autumn menu for the bakery with soups')
  assert.ok(long.length <= MAX_TITLE_CHARS, long)
  assert.ok(long.endsWith('…'))
  assert.ok(!/\s…$/.test(long), 'no space before the ellipsis')
  assert.ok('Could you help me brainstorm a cozy autumn menu'.startsWith(long.slice(0, -1)))
  assert.equal(titleFrom('   '), 'A new chat')
})

test('no index yet: every project starts with no chats, and nothing is written', () => {
  assert.deepEqual(openIndex().list('bakery'), [])
  assert.equal(existsSync(file), false)
})

test('several chats per project, newest first, each project kept apart', () => {
  const index = openIndex()
  index.start({ id: 's1', projectId: 'bakery', firstMessage: 'Soup ideas' })
  tick()
  index.start({ id: 'b1', projectId: 'garden', firstMessage: 'Flower names' })
  tick()
  index.start({ id: 's2', projectId: 'bakery', firstMessage: 'Cake ideas' })
  assert.deepEqual(index.list('bakery').map((c) => c.title), ['Cake ideas', 'Soup ideas'])
  assert.deepEqual(index.list('garden').map((c) => c.id), ['b1'])
  tick()
  index.finishTurn('s1')
  assert.deepEqual(index.list('bakery').map((c) => c.id), ['s1', 's2'], 'used again = moves to the top')
})

test('turns and stopped turns are counted, and everything survives a restart', () => {
  const index = openIndex()
  index.start({ id: 's1', projectId: 'bakery', firstMessage: 'Soup ideas' })
  index.finishTurn('s1')
  index.finishTurn('s1', { stopped: true })
  const reopened = openIndex().get('s1')
  assert.equal(reopened.turns, 2)
  assert.deepEqual(reopened.stopped, [1])
  assert.equal(reopened.title, 'Soup ideas')
  assert.equal(reopened.createdAt, '2026-11-20T10:00:00.000Z')
})

test('the index only holds titles and dates, never the conversation itself', () => {
  const index = openIndex()
  index.start({ id: 's1', projectId: 'bakery', firstMessage: 'my secret recipe is cinnamon' })
  const saved = JSON.parse(readFileSync(file, 'utf8'))
  assert.deepEqual(Object.keys(saved.conversations[0]).sort(), [
    'createdAt', 'id', 'projectId', 'stopped', 'title', 'turns', 'updatedAt',
  ])
  assert.equal(readdirSync(path.dirname(file)).filter((name) => name.endsWith('.saving')).length, 0)
})

test('an unreadable index is kept to one side, never deleted', () => {
  openIndex().start({ id: 's1', projectId: 'bakery', firstMessage: 'hi' })
  writeFileSync(file, '{ not json')
  const index = openIndex()
  assert.deepEqual(index.list('bakery'), [])
  const kept = readdirSync(path.dirname(file)).filter((name) => name.startsWith('conversations.json.unreadable-'))
  assert.equal(kept.length, 1)
  assert.equal(readFileSync(path.join(path.dirname(file), kept[0]), 'utf8'), '{ not json')
})

test('the same chat id cannot be added twice; unknown chats are ignored', () => {
  const index = openIndex()
  index.start({ id: 's1', projectId: 'bakery', firstMessage: 'hi' })
  assert.throws(() => index.start({ id: 's1', projectId: 'garden', firstMessage: 'hi' }))
  assert.equal(index.finishTurn('nope'), null)
})
