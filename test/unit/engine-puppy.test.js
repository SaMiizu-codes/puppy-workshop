// The Workshop's chat connection on the native engine, against the fake engine:
// a turn with thoughts, native approvals passed through untouched, stop,
// slash commands, global model/agent wording, and what Code Puppy says back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import { startFakeEngine } from '../helpers/fake-engine.js'
import { Engine } from '../../src/main/engine/engine.js'
import { EnginePuppy, PuppyStatus } from '../../src/main/engine/engine-puppy.js'
import { describeTool, permissionRequestOf, transcriptOf } from '../../src/main/engine/describe.js'
import { readDroppedPaths, withDroppedPaths } from '../../src/main/engine/dropped-text.js'
import { agentChoicesOf, modelChoicesOf, switchedAgentOf } from '../../src/main/engine/choices.js'
import { SILENT_END_NOTICE, friendlyError } from '../../src/shared/friendly-errors.js'

const until = async (check, ms = 5000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const value = check()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('timed out')
}

async function connected(fakeOptions) {
  const fake = await startFakeEngine(fakeOptions)
  const engine = new Engine({
    cwd: 'C:\\fixture',
    stateDir: os.tmpdir(),
    installed: () => ({ command: 'code-puppy', codePuppy: '1.0.6', pax: '0.81.0' }),
    makeProcess: () => ({ start: async () => ({ url: fake.url, token: fake.token }), on: () => {}, stop: () => {}, outputTail: '' }),
    autoRestart: false,
  })
  const puppy = new EnginePuppy({ engine, folder: 'C:\\sandbox' })
  const seen = { update: [], 'permission-request': [], 'permission-closed': [] }
  for (const name of Object.keys(seen)) puppy.on(name, (payload) => seen[name].push(payload))
  await puppy.start()
  return { fake, engine, puppy, seen, close: async () => (puppy.dispose(), await fake.close()) }
}

test('a turn: thoughts and words stream, the new chat is announced first', async () => {
  const { fake, puppy, seen, close } = await connected()
  try {
    assert.equal(puppy.state.status, PuppyStatus.READY)
    puppy.useFolder('C:\\projects\\demo', 'p1')
    let started = null
    const text = 'line one\n\n    indented code\n\ttab \u2014 \ud83d\udc36'
    const result = await puppy.sendMessage(text, { onSessionStarted: (id) => (started = id) })
    assert.equal(result.sessionId, started)
    assert.equal(result.stopReason, 'end_turn')
    assert.equal(fake.sessions.get(started).workspace, 'C:\\projects\\demo')
    assert.equal(fake.sent.find((call) => call.path.endsWith('/input')).body.text, text, 'sent exactly as typed')
    const thought = seen.update.filter((u) => u.type === 'thought').map((u) => u.text).join('')
    const words = seen.update.filter((u) => u.type === 'text').map((u) => u.text).join('')
    assert.equal(thought, 'First I sniff around.\nThen I wag.')
    assert.match(words, /^Woof! Here is the \*\*answer\*\*/)
    assert.equal(puppy.state.status, PuppyStatus.READY)
  } finally {
    await close()
  }
})

test('approvals: every native option reaches the window and the answer goes back unchanged', async () => {
  const { fake, puppy, seen, close } = await connected()
  try {
    const sending = puppy.sendMessage('please write a file')
    const request = await until(() => seen['permission-request'][0])
    assert.equal(request.questionKind, 'approval')
    assert.deepEqual(request.options.map((o) => o.label), ['Approve', 'Approve for this session', 'Deny'])
    assert.match(request.detail, /\+a/, 'the diff is shown')
    await puppy.answerPermission(request.id, { choices: { [request.questions[0].header]: ['Approve for this session'] } })
    assert.deepEqual(fake.sent.at(-1).body, { answers: [{ header: request.questions[0].header, selected: ['Approve for this session'] }] })
    assert.equal(seen['permission-closed'][0].answer, 'allowed')
    assert.equal((await sending).stopReason, 'end_turn')

    // A typed reason denies, as Code Puppy's own rule says.
    const again = puppy.sendMessage('write once more', { sessionId: (await sending).sessionId })
    const second = await until(() => seen['permission-request'][1])
    await puppy.answerPermission(second.id, { custom: { [second.questions[0].header]: 'not that file, please' } })
    assert.deepEqual(fake.sent.at(-1).body, { answers: [{ header: second.questions[0].header, custom: 'not that file, please' }] })
    assert.equal(seen['permission-closed'][1].answer, 'declined')
    await again
  } finally {
    await close()
  }
})

test('stop while an approval waits: cancelled, and the question is withdrawn', async () => {
  const { puppy, seen, close } = await connected()
  try {
    const sending = puppy.sendMessage('write something')
    await until(() => seen['permission-request'][0])
    assert.equal(await puppy.stop(), true)
    assert.equal((await sending).stopReason, 'cancelled')
    await until(() => seen['permission-closed'].some((c) => c.answer === 'cancelled'))
  } finally {
    await close()
  }
})

test('a bare command whose form the window would show is summarised in the chat', async () => {
  const { puppy, seen, close } = await connected()
  try {
    const result = await puppy.sendMessage('/permissions')
    assert.equal(result.command, '/permissions')
    assert.equal(result.stopReason, 'end_turn')
    assert.ok(seen.update.some((u) => u.type === 'text' && /\/permissions/.test(u.text)))
  } finally {
    await close()
  }
})

test('commands: what Code Puppy says comes back as the reply; an error is a failed reply', async () => {
  const { puppy, seen, close } = await connected()
  try {
    const done = await puppy.sendMessage('/compact')
    assert.equal(done.stopReason, 'end_turn')
    assert.ok(seen.update.some((u) => u.type === 'text' && u.text === 'Done: /compact'))
    const failed = await puppy.sendMessage('/oops')
    assert.equal(failed.stopReason, 'refusal')
    assert.equal(failed.failureNotice, 'Unknown command: /oops')
  } finally {
    await close()
  }
})

test('model and agent are switched natively, and reported as global', async () => {
  const { fake, puppy, close } = await connected()
  try {
    const models = await puppy.modelChoices()
    assert.equal(models.global, true)
    assert.deepEqual(models.models.map((m) => m.value), ['test', 'other'])
    const agents = await puppy.agentChoices()
    assert.equal(agents.global, true)
    assert.equal(agents.current, 'code-puppy')
    assert.deepEqual(agents.agents.map((a) => a.name), ['code-puppy', 'planning'])

    const switched = await puppy.applySetting(null, 'agent', 'planning')
    assert.equal(switched.current, 'planning')
    assert.equal(fake.sent.at(-1).body.text, '/agent planning', 'the native command, typed into Code Puppy')
    await puppy.applySetting(null, 'model', 'other')
    assert.equal(fake.sent.at(-1).body.text, '/model other')
    assert.equal(puppy.state.model, 'other')
    await assert.rejects(puppy.applySetting(null, 'agent', 'two words'), /isn.t an agent name/)
    await assert.rejects(puppy.applySetting(null, 'model', 'a\nb'), /isn.t a model name/)
  } finally {
    await close()
  }
})

test('model and agent choices come from Code Puppy\u2019s own answers', () => {
  const form = { title: 'Model', fields: [{ key: 'model', label: 'Model', value: 'claude-code:opus', choices: [{ value: 'claude-code:opus', label: 'claude-code:opus' }, { value: 'openai:gpt-5', label: 'GPT-5' }, { value: '(not set)' }] }] }
  assert.deepEqual(modelChoicesOf(form), { models: [{ value: 'claude-code:opus', name: 'claude-code:opus' }, { value: 'openai:gpt-5', name: 'GPT-5' }], current: 'claude-code:opus' })
  assert.deepEqual(modelChoicesOf(null), { models: [], current: null })

  const listing = [
    'Agents (switch with /agent NAME, pin a model with /agent pin):',
    '* code-puppy  (claude-code:opus) Code Puppy - The default agent',
    '  planning  -> openai:gpt-5 Planning Agent - Plans things',
    '  reviewer  Reviewer',
  ].join('\n')
  const { agents, current } = agentChoicesOf(listing)
  assert.equal(current, 'code-puppy')
  assert.deepEqual(agents.map((a) => [a.name, a.display, a.model]), [
    ['code-puppy', 'Code Puppy', 'claude-code:opus'],
    ['planning', 'Planning Agent', 'openai:gpt-5'],
    ['reviewer', 'Reviewer', null],
  ])
  assert.equal(switchedAgentOf('Switched to Planning Agent (planning). It runs with openai:gpt-5.'), 'planning')
  assert.equal(switchedAgentOf('Unknown agent: x'), null)
})

test('helpers: dropped paths, tool titles, transcripts, question shape', () => {
  assert.equal(withDroppedPaths('look', [{ path: 'C:\\a\\b.txt' }, { path: 'C:\\My Files\\c.md' }]), 'look\n\n@C:\\a\\b.txt\n@"C:\\My Files\\c.md"')
  assert.equal(withDroppedPaths('plain'), 'plain')
  assert.deepEqual(readDroppedPaths('look\n\n@C:\\a\\b.txt\n@"C:\\My Files\\c.md"'), { text: 'look', dropped: [{ name: 'b.txt' }, { name: 'c.md' }] })
  assert.deepEqual(readDroppedPaths('@C:\\only.txt'), { text: '', dropped: [{ name: 'only.txt' }] })
  assert.deepEqual(readDroppedPaths('email me @ home\n\nthanks @sam and you'), { text: 'email me @ home\n\nthanks @sam and you', dropped: [] }, 'typed @ words stay')
  assert.equal(describeTool('run_command', '{"command":"npm test"}').title, 'npm test')
  assert.equal(describeTool('write_file', { path: 'a.txt' }).kind, 'edit')
  assert.equal(describeTool('mystery', 'not json').title, 'mystery')
  const transcript = transcriptOf([
    { kind: 'user', text: 'hi', images: [] },
    { kind: 'thinking', text: 'hmm' },
    { kind: 'assistant', text: 'hello' },
    { kind: 'tool', tool: { name: 'read_file', args: '{"path":"x"}' } },
    { kind: 'assistant', text: ' again' },
  ])
  assert.deepEqual(transcript, [
    { role: 'user', text: 'hi' },
    { role: 'puppy', text: 'hello again', activity: [{ kind: 'thought', text: 'hmm' }, { kind: 'tool', title: 'Read x' }] },
  ])
  const plan = permissionRequestOf('s', { id: 'q', kind: 'plan', questions: [{ header: 'Plan', question: 'Go?', options: [{ label: 'Yes' }, { label: 'No' }] }], approval: null })
  assert.equal(plan.questionKind, 'plan')
  assert.equal(plan.title, 'Go?')
})

test('a message Code Puppy drops without a word ends as a failed turn with a reason, not an endless wait', async () => {
  const { puppy, close } = await connected()
  try {
    const result = await puppy.sendMessage('please go silent')
    assert.equal(result.stopReason, 'refusal')
    assert.equal(result.failureNotice, SILENT_END_NOTICE)
    assert.equal(friendlyError(result.failureNotice).kind, 'silent-end')
    assert.equal(puppy.state.status, PuppyStatus.READY, 'the chat can take the next message')
    assert.equal((await puppy.sendMessage('hello again', { sessionId: result.sessionId })).stopReason, 'end_turn')
  } finally {
    await close()
  }
})

test('the agents plugin, on in a fresh profile, is switched off at start and the window is told', async () => {
  const plugins = [{ name: 'agents', status: 'on' }, { name: 'coder', status: 'on' }]
  const { fake, puppy, close } = await connected({ plugins })
  try {
    await until(() => puppy.state.repairNotice)
    assert.match(puppy.state.repairNotice, /agents/)
    assert.equal(plugins[0].status, 'off')
    assert.equal(plugins[1].status, 'on', 'nothing else is touched')
    assert.equal(fake.sent.filter((call) => call.body?.text === '/plugins disable agents').length, 1)
  } finally {
    await close()
  }
})

test('plugins already fine: no command is sent and no note is shown', async () => {
  const { fake, puppy, close } = await connected({ plugins: [{ name: 'agents', status: 'off' }] })
  try {
    await until(() => fake.sent.some((call) => call.path === '/api/plugins'))
    assert.equal(puppy.state.repairNotice, '')
    assert.equal(fake.sent.filter((call) => call.body?.text?.startsWith('/plugins')).length, 0)
  } finally {
    await close()
  }
})
