// The sign-in runner: Code Puppy's own dialogs, the answers the Workshop already knows, the browser link, and the
// promise that a secret is only ever answered from the secure window and never shows anywhere else.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { dialogOf } from '../../src/main/engine/adapters/web-v2.js'
import { AuthFlow, failureWords } from '../../src/main/providers/auth-flow.js'
import { planFor } from '../../src/main/providers/plans.js'

const SENTINEL = ['sk', 'ant', 'SENTINEL', '0123456789abcdef'].join('-') // built, so no secret scanner mistakes a test value for a real key

/** A stand-in for the Engine: runAction waits for the test to finish it; dialogs are pushed in; answers are recorded. */
function fakeEngine() {
  const engine = new EventEmitter()
  engine.answers = []
  engine.actions = []
  engine.runAction = (command, key) =>
    new Promise((resolve, reject) => {
      engine.actions.push({ command, key })
      engine.finish = resolve
      engine.fail = reject
    })
  engine.answerDialog = async (id, value) => {
    engine.answers.push({ id, value })
  }
  engine.dialog = (raw) => engine.emit('event', { type: 'dialog', dialog: dialogOf({ id: `d${engine.answers.length}-${raw.title}`, description: '', options: [], ...raw }) })
  return engine
}

function setup() {
  const engine = fakeEngine()
  const opened = []
  const secret = { opened: [], closed: 0, open: (details) => secret.opened.push(details), close: () => (secret.closed += 1) }
  const flow = new AuthFlow({ engine, openLink: (url) => opened.push(url), secret })
  const views = []
  flow.on('auth-flow', (view) => views.push(view))
  return { engine, flow, secret, opened, views }
}
const tick = () => new Promise((resolve) => setImmediate(resolve))

test('ChatGPT: "Add an account" is answered for you, then the browser link opens by itself and the waiting dialog closes by itself', async () => {
  const { engine, flow, opened, views } = setup()
  flow.start(planFor('chatgpt'))
  assert.deepEqual(engine.actions, [{ command: 'login', key: 'add' }])
  engine.dialog({ id: 'a', kind: 'choose', title: 'Add an account', options: [{ value: 'openai-codex' }, { value: 'github-copilot' }, { value: 'claude-code' }] })
  await tick()
  assert.deepEqual(engine.answers, [{ id: 'a', value: 'openai-codex' }], 'nobody scrolls a list of providers')
  engine.dialog({ id: 'w', kind: 'wait', title: 'Signing in to ChatGPT/Codex' })
  engine.emit('event', { type: 'dialog-shown', id: 'w', text: 'Open this link to sign in:\n\nhttps://auth.openai.com/oauth/authorize?client_id=x&state=y' })
  assert.deepEqual(opened, ['https://auth.openai.com/oauth/authorize?client_id=x&state=y'])
  assert.equal(flow.view.link, 'https://auth.openai.com/oauth/authorize?client_id=x&state=y')
  assert.equal(flow.view.dialog.kind, 'wait')
  engine.emit('event', { type: 'dialog-shown', id: 'w', text: 'Open this link to sign in:\n\nhttps://auth.openai.com/oauth/authorize?client_id=x&state=y' })
  assert.equal(opened.length, 1, 'the same link is opened once')
  flow.reopenLink()
  assert.equal(opened.length, 2, 'unless the person asks again')
  engine.emit('event', { type: 'dialog-closed', id: 'w' })
  engine.finish({ messages: ['Codex connected. Credentials saved in the OS credential store.'] })
  await tick()
  assert.deepEqual([flow.view.finished, flow.view.ok, flow.view.messages], [true, true, ['Codex connected. Credentials saved in the OS credential store.']])
  assert.ok(views.some((view) => view.active && view.dialog?.kind === 'wait'))
  assert.equal(flow.busy, false)
})

test('a link that is not a recognised sign-in page is shown as text and never opened', async () => {
  const { engine, flow, opened } = setup()
  flow.start(planFor('chatgpt'))
  engine.dialog({ id: 'w', kind: 'wait', title: 'Signing in', shown: 'Open https://evil.example/phish now' })
  assert.deepEqual(opened, [])
  assert.equal(flow.view.link, null)
  flow.reopenLink()
  assert.deepEqual(opened, [])
})

test('GitHub Copilot: the device code stays visible beside the link', async () => {
  const { engine, flow, opened } = setup()
  flow.start(planFor('copilot'))
  engine.dialog({ id: 'a', kind: 'choose', title: 'Add an account', options: [{ value: 'openai-codex' }, { value: 'github-copilot' }] })
  await tick()
  assert.equal(engine.answers[0].value, 'github-copilot')
  engine.dialog({ id: 'w', kind: 'wait', title: 'Signing in to GitHub Copilot', shown: 'Open https://github.com/login/device and enter the code\n\nABCD-1234' })
  assert.deepEqual(opened, ['https://github.com/login/device'])
  assert.match(flow.view.shown, /ABCD-1234/)
  assert.doesNotMatch(flow.view.shown, /https:/, 'the link is a button; the code is the text')
})

test('API key: provider and account name are answered; the key is asked for in the secure window, never in the main window', async () => {
  const { engine, flow, secret, views } = setup()
  flow.start(planFor('api-key', { provider: 'anthropic', name: 'main' }))
  engine.dialog({ id: 'a', kind: 'choose', title: 'Add an account', options: [{ value: 'openai-codex' }, { value: 'anthropic' }] })
  await tick()
  engine.dialog({ id: 'n', kind: 'text', title: 'Name the new anthropic account', label: 'Name', initial: 'account-1' })
  await tick()
  assert.deepEqual(engine.answers.map((a) => a.value), ['anthropic', 'main'])
  engine.dialog({ id: 'k', kind: 'text', title: 'anthropic API key for anthropic@main', label: 'Token', secret: true })
  assert.deepEqual(secret.opened, [{ id: 'k', title: 'anthropic API key for anthropic@main', label: 'Token' }])
  assert.equal(flow.view.secretOpen, true)
  assert.throws(() => flow.answer('k', SENTINEL), /secure window/, 'the main window can never answer a secret')
  assert.equal(engine.answers.length, 2)
  flow.secretAnswer('k', SENTINEL)
  await tick()
  assert.deepEqual(engine.answers.at(-1), { id: 'k', value: SENTINEL })
  engine.emit('event', { type: 'dialog-closed', id: 'k' })
  engine.finish({ messages: ['anthropic@main connected, saved in the OS credential store.'] })
  await tick()
  assert.equal(secret.closed > 0, true)
  const everythingTheWindowSaw = JSON.stringify([...views, flow.view])
  assert.equal(everythingTheWindowSaw.includes(SENTINEL), false, 'the secret is in no view')
  assert.equal(everythingTheWindowSaw.includes('sk-ant'), false)
})

test('a secret answer is only taken for the secret dialog that is open', async () => {
  const { engine, flow } = setup()
  flow.start(planFor('api-key', { provider: 'groq', name: 'main' }))
  assert.equal(flow.secretAnswer('nope', SENTINEL), false)
  engine.dialog({ id: 'plain', kind: 'text', title: 'Something else', label: 'Name' })
  assert.equal(flow.secretAnswer('plain', SENTINEL), false, 'a normal dialog is not a place for a secret')
  assert.equal(engine.answers.length, 0)
})

test('a dialog the plan does not know is shown to the person, as Code Puppy worded it', async () => {
  const { engine, flow } = setup()
  flow.start(planFor('add-model', { provider: 'anthropic', account: 'main' }))
  engine.dialog({ id: 'p', kind: 'choose', title: 'Add a model: provider', options: [{ value: 'anthropic' }] })
  await tick()
  engine.dialog({ id: 'm', kind: 'choose', title: 'Add a model: anthropic', options: [{ value: 'anthropic:claude-a', label: 'claude-a' }, { value: 'anthropic:claude-b', label: 'claude-b' }] })
  assert.equal(flow.view.dialog.title, 'Add a model: anthropic')
  assert.deepEqual(flow.view.dialog.options.map((o) => o.value), ['anthropic:claude-a', 'anthropic:claude-b'])
  flow.answer('m', 'anthropic:claude-b')
  engine.dialog({ id: 'acc', kind: 'choose', title: 'Which anthropic account?', options: [{ value: 'anthropic@default:claude-b' }, { value: 'anthropic@main:claude-b' }] })
  await tick()
  assert.deepEqual(engine.answers.map((a) => a.value), ['anthropic', 'anthropic:claude-b', 'anthropic@main:claude-b'], 'the account just made is the one chosen')
})

test('cancelling backs out of the open dialog and says so; a plan that can\u2019t find its option ends instead of guessing', async () => {
  const one = setup()
  one.flow.start(planFor('chatgpt'))
  one.engine.dialog({ id: 'w', kind: 'wait', title: 'Signing in' })
  one.flow.cancel()
  await tick()
  assert.deepEqual(one.engine.answers, [{ id: 'w', value: null }])
  one.engine.finish({ messages: ['ChatGPT/Codex sign-in cancelled.'] })
  await tick()
  assert.deepEqual([one.flow.view.ok, one.flow.view.cancelled], [false, true])

  const two = setup()
  two.flow.start(planFor('api-key', { provider: 'not-a-provider', name: 'main' }))
  two.engine.dialog({ id: 'a', kind: 'choose', title: 'Add an account', options: [{ value: 'openai-codex' }] })
  await tick()
  assert.equal(two.engine.answers[0].value, null)
  two.engine.finish({ messages: [] })
  await tick()
  assert.equal(two.flow.view.ok, false)
  assert.match(two.flow.view.error, /doesn.t offer that/)
})

test('Code Puppy\u2019s refusals become plain words, and "in the terminal" is flagged', async () => {
  const { engine, flow } = setup()
  flow.start(planFor('chatgpt'))
  engine.fail(new Error('Sign in to claude-code in the terminal: /login claude-code.'))
  await tick()
  assert.deepEqual([flow.view.ok, flow.view.terminal], [false, true])
  assert.match(flow.view.error, /in the terminal/)
  assert.match(failureWords(new Error('fetch failed')), /took too long/)
  assert.match(failureWords(null), /couldn.t finish/)
})

test('one sign-in at a time; a stopped engine ends the one open', async () => {
  const { engine, flow } = setup()
  flow.start(planFor('chatgpt'))
  assert.throws(() => flow.start(planFor('copilot')), /Another sign-in is open/)
  engine.emit('state', { state: 'offline' })
  await tick()
  assert.equal(flow.busy, false)
  assert.deepEqual([flow.view.ok, flow.view.cancelled], [false, true])
  engine.finish({ messages: ['late'] }) // the engine's own answer arriving afterwards changes nothing
  await tick()
  assert.equal(flow.view.ok, false)
  flow.dismiss()
  assert.equal(flow.view.finished, false)
})

test('manage-account runs Code Puppy\u2019s own row for that account', async () => {
  const { engine, flow } = setup()
  flow.start(planFor('manage-account', { key: 'anthropic@main' }))
  assert.deepEqual(engine.actions, [{ command: 'accounts', key: 'anthropic@main' }])
  assert.throws(() => planFor('manage-account', {}), /Pick an account/)
})
