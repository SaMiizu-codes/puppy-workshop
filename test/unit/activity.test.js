import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ActivityNotebook, promptFingerprint } from '../../src/main/activity/activity-notebook.js'
import { mergeTurn, restoreActivity } from '../../src/main/activity/restore.js'
import { LIMITS, toNotebookEntries, TurnActivity } from '../../src/main/activity/turn-activity.js'

const quietLog = { warn: () => {} }
const fixedNow = () => new Date('2026-11-20T12:00:00Z')

// ---------- TurnActivity ----------

test('thinking pieces join into one note until something else happens', () => {
  const activity = new TurnActivity({ now: fixedNow })
  activity.thought('Hmm, ')
  activity.thought('soup.')
  activity.tool({ id: 't1', title: 'Read', status: 'in_progress' })
  activity.thought('Done.')
  assert.deepEqual(activity.entries.map((e) => e.text ?? e.title), ['Hmm, soup.', 'Read', 'Done.'])
  assert.equal(activity.entries[0].at, '2026-11-20T12:00:00.000Z')
})

test('tool updates change their entry in place and never lose earlier details', () => {
  const activity = new TurnActivity()
  activity.tool({ id: 't1', title: 'Run: npm test', command: 'npm test', status: 'in_progress', paths: [] })
  const changed = activity.tool({ id: 't1', title: null, status: 'failed', problem: 'exit code 1', paths: [] })
  assert.equal(activity.entries.length, 1)
  assert.deepEqual([changed.title, changed.command, changed.status, changed.problem], ['Run: npm test', 'npm test', 'failed', 'exit code 1'])
})

test('reasoning summaries are their own kind of entry', () => {
  const activity = new TurnActivity()
  activity.tool({ id: 'r1', title: 'agent_share_your_reasoning', reasoning: { text: 'Plan', nextSteps: '1. Go' } })
  activity.tool({ id: 'r1', status: 'completed' })
  const [entry] = activity.entries
  assert.deepEqual([entry.kind, entry.text, entry.nextSteps, entry.status], ['reasoning', 'Plan', '1. Go', 'completed'])
})

test('long or many things are trimmed so the notebook stays light', () => {
  const activity = new TurnActivity()
  const many = Array.from({ length: 20 }, (_, i) => `C:/file${i}.txt`)
  activity.tool({ id: 't1', title: 'x'.repeat(500), command: 'y'.repeat(5000), paths: many })
  const [entry] = activity.entries
  assert.equal(entry.title.length, LIMITS.title)
  assert.equal(entry.command.length, LIMITS.command)
  assert.equal(entry.paths.length, LIMITS.paths)
  for (let i = 0; i < LIMITS.entries + 50; i++) activity.error(`e${i}`)
  assert.equal(activity.entries.length, LIMITS.entries, 'a runaway turn stops at the limit')
})

test('permissions: only the first line of the detail is kept, and answers fill in', () => {
  const activity = new TurnActivity()
  activity.permissionAsked({ id: 'p1', title: 'Write file', detail: 'C:/a.txt\nwhole file contents here' })
  activity.permissionAnswered({ id: 'p1', answer: 'allowed', label: 'Allow once' })
  assert.equal(activity.permissionAnswered({ id: 'unknown', answer: 'allowed' }), null)
  const [entry] = activity.entries
  assert.deepEqual([entry.detail, entry.answer, entry.answerLabel], ['C:/a.txt', 'allowed', 'Allow once'])
})

test('notebook entries swap thinking text for a placeholder and drop ids', () => {
  const activity = new TurnActivity({ now: fixedNow })
  activity.thought('Secret plan')
  activity.stopped()
  assert.deepEqual(toNotebookEntries(activity.entries), [
    { kind: 'thought', at: '2026-11-20T12:00:00.000Z', chars: 11 },
    { kind: 'stopped', at: '2026-11-20T12:00:00.000Z' },
  ])
})

// ---------- ActivityNotebook ----------

let dir
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'workshop-activity-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const page = (prompt, entries = [], outcome = 'done') => ({ prompt: promptFingerprint(prompt), outcome, entries })

test('pages are added per chat and survive a restart', () => {
  new ActivityNotebook({ dir, log: quietLog }).addTurn('sess_1', page('hi'))
  new ActivityNotebook({ dir, log: quietLog }).addTurn('sess_1', page('again'))
  const notebook = new ActivityNotebook({ dir, log: quietLog })
  assert.equal(notebook.turns('sess_1').length, 2)
  assert.deepEqual(notebook.turns('sess_2'), [])
})

test('chat ids can never escape the notebook folder', () => {
  const notebook = new ActivityNotebook({ dir, log: quietLog })
  for (const bad of ['../evil', 'a/b', 'C:\\x', '', null]) {
    assert.throws(() => notebook.addTurn(bad, page('hi')), TypeError)
  }
  assert.throws(() => notebook.addTurn('sess_1', { prompt: 'x', outcome: 'maybe', entries: [] }), TypeError)
})

test('an unreadable notebook is set aside, never deleted', () => {
  writeFileSync(path.join(dir, 'sess_1.json'), '{ broken')
  assert.deepEqual(new ActivityNotebook({ dir, log: quietLog }).turns('sess_1'), [])
  assert.ok(readdirSync(dir).some((name) => name.startsWith('sess_1.json.unreadable-')))
})

test('fingerprints ignore spacing differences but never store the message', () => {
  assert.equal(promptFingerprint('Soup  ideas\n'), promptFingerprint('Soup ideas'))
  assert.notEqual(promptFingerprint('Soup ideas'), promptFingerprint('Cake ideas'))
  assert.ok(!promptFingerprint('MARMALADE').includes('MARMALADE'))
})

// ---------- restore ----------

const note = (text) => ({ kind: 'thought', text })
const placeholder = (chars, at = 'T') => ({ kind: 'thought', at, chars })

test('replayed notes fill the placeholders in order, around the notebook\u2019s other entries', () => {
  const merged = mergeTurn(
    { entries: [placeholder(5), { kind: 'tool', at: 'T', title: 'Read' }, placeholder(6)] },
    [note('First'), { kind: 'tool', title: 'Read' }, note('Second')],
  )
  assert.deepEqual(merged.map((e) => e.text ?? e.title), ['First', 'Read', 'Second'])
})

test('a note saved in two parts goes back into its one placeholder', () => {
  const merged = mergeTurn({ entries: [placeholder(10)] }, [note('Hello'), note('World')])
  assert.deepEqual(merged, [{ kind: 'thought', at: 'T', text: 'Hello\n\nWorld' }])
})

test('missing and extra notes are flagged honestly, never invented', () => {
  assert.deepEqual(mergeTurn({ entries: [placeholder(5)] }, []), [{ kind: 'thought', at: 'T', text: null, unsaved: true }])
  const extra = mergeTurn({ entries: [] }, [note('Surprise')])
  assert.deepEqual(extra, [{ kind: 'thought', at: null, text: 'Surprise', orderUnsure: true }])
})

test('turns with no page (older chats) still show their saved thoughts, without made-up details', () => {
  const merged = mergeTurn(null, [note('Old thought'), { kind: 'tool', title: 'Read file' }, { kind: 'tool', title: 'agent_share_your_reasoning' }])
  assert.deepEqual(merged.map((e) => e.kind), ['thought', 'tool', 'reasoning'])
  assert.equal(merged[1].detailsMissing, true)
  assert.equal(merged[2].text, null)
})

test('pages line up with turns by message, so a turn missing from Code Puppy can\u2019t shift the rest', () => {
  const transcript = [
    { role: 'user', text: 'one' },
    { role: 'puppy', text: 'Re one', activity: [note('Think one')] },
    // "two" failed and isn't in Code Puppy's history at all
    { role: 'user', text: 'three' },
    { role: 'puppy', text: 'Re three', activity: [note('Think three')] },
  ]
  const pages = [page('one', [placeholder(9)]), page('two', [{ kind: 'error', at: 'T', text: 'boom' }], 'failed'), page('three', [placeholder(11)])]
  const restored = restoreActivity(transcript, pages)
  assert.deepEqual(restored.map((m) => m.text), ['one', 'Re one', 'three', 'Re three'])
  assert.equal(restored[3].activity[0].text, 'Think three')
})

test('a failed turn with no reply still gets its bubble back, with its activity', () => {
  const restored = restoreActivity(
    [{ role: 'user', text: 'hi' }],
    [{ ...page('hi', [{ kind: 'error', at: 'T', text: 'boom' }], 'failed'), friendlyError: 'Biscuit hit a snag.' }],
  )
  assert.deepEqual(restored[1].activity.map((e) => e.kind), ['error'])
  assert.deepEqual([restored[1].outcome, restored[1].friendlyError], ['failed', 'Biscuit hit a snag.'])
})

test('the same message sent twice matches its pages in order', () => {
  const transcript = [
    { role: 'user', text: 'again' },
    { role: 'puppy', text: 'A', activity: [] },
    { role: 'user', text: 'again' },
    { role: 'puppy', text: 'B', activity: [] },
  ]
  const pages = [page('again', [{ kind: 'stopped', at: '1' }]), page('again', [{ kind: 'error', at: '2', text: 'x' }])]
  const restored = restoreActivity(transcript, pages)
  assert.deepEqual([restored[1].activity[0].kind, restored[3].activity[0].kind], ['stopped', 'error'])
})
