// What the Workshop reads from Code Puppy about AI providers: connections, models that are really usable, links.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ACCOUNT_NAME,
  accountsOf,
  API_KEY_PROVIDERS,
  claudeStateOf,
  firstLink,
  groupModels,
  isSignInLink,
  keyNamesOf,
  modelState,
  needsTerminal,
  parseModelName,
  PROVIDER_CARDS,
  withoutLink,
  withStates,
} from '../../src/shared/providers.js'

const form = (...rows) => ({ title: 'Accounts', fields: rows.map(([key, value]) => ({ key, label: `${key} · default`, value })) })

test('accounts are read from Code Puppy\u2019s form: signed in or not, never a credential', () => {
  const accounts = accountsOf(form(['openai-codex', 'signed in'], ['anthropic@work', 'signed in'], ['github-copilot', 'signed out'], ['add', '']))
  assert.deepEqual(accounts.map((a) => [a.login, a.provider, a.profile, a.signedIn]), [
    ['openai-codex', 'openai-codex', null, true],
    ['anthropic@work', 'anthropic', 'work', true],
    ['github-copilot', 'github-copilot', null, false],
  ])
  assert.deepEqual(accountsOf(null), [])
  assert.deepEqual(accountsOf(form(['gateway:openai@x', 'signed in']))[0].login, 'gateway/openai@x', 'a / is written as : in a row key')
})

test('saved keys are names only', () => {
  assert.deepEqual(keyNamesOf({ fields: [{ key: 'ANTHROPIC_MAIN', label: 'ANTHROPIC_MAIN' }, { key: 'add' }] }), ['ANTHROPIC_MAIN'])
})

test('Claude Code\u2019s own status words become a state', () => {
  assert.equal(claudeStateOf('Signed in to Claude Code; tokens are kept in the OS keyring.'), 'signed-in')
  assert.equal(claudeStateOf('Not signed in (sign-in would be kept in a file). Run /login claude-code.'), 'signed-out')
  assert.equal(claudeStateOf('something else'), 'unknown')
  assert.equal(claudeStateOf(undefined), 'unknown')
})

test('a model name is split into provider, account and model', () => {
  assert.deepEqual(parseModelName('anthropic@work:claude-x'), { provider: 'anthropic', profile: 'work', model: 'claude-x' })
  assert.deepEqual(parseModelName('openai-codex:gpt-6'), { provider: 'openai-codex', profile: null, model: 'gpt-6' })
  assert.equal(parseModelName('plain').provider, '')
})

test('a listed model is not a usable one: only a signed-in account behind it makes it ready', () => {
  const none = { accounts: [], claude: 'signed-out' }
  // A brand-new Code Puppy lists a ChatGPT model for everybody.
  assert.equal(modelState('openai-codex:gpt-6-astra', none), 'needs-sign-in')
  assert.equal(modelState('claude-code:claude-x', none), 'needs-sign-in')
  assert.equal(modelState('anthropic:claude-x', none), 'unknown', 'an API-key provider may use a key from the environment: Code Puppy only finds out by trying')
  const some = { accounts: [{ provider: 'openai-codex', profile: null, signedIn: true }, { provider: 'anthropic', profile: 'work', signedIn: true }, { provider: 'github-copilot', profile: null, signedIn: false }], claude: 'signed-in' }
  assert.equal(modelState('openai-codex:gpt-6', some), 'ready')
  assert.equal(modelState('anthropic@work:claude-x', some), 'ready')
  assert.equal(modelState('anthropic@other:claude-x', some), 'unknown')
  assert.equal(modelState('anthropic:claude-x', some), 'unknown', 'a model without an account name uses the default account, which is not the signed-in one')
  assert.equal(modelState('github-copilot:gpt', some), 'needs-sign-in')
  assert.equal(modelState('claude-code:claude-x', some), 'ready')
  assert.equal(modelState('claude-code:claude-x', { accounts: [], claude: 'unknown' }), 'unknown')
})

test('models are grouped ready first, and carry their provider', () => {
  const states = { accounts: [{ provider: 'openai-codex', profile: null, signedIn: true }], claude: 'signed-out' }
  const choices = withStates({ models: [{ value: 'claude-code:c', name: 'c' }, { value: 'openai-codex:g', name: 'g' }, { value: 'groq:m', name: 'm' }], current: 'openai-codex:g' }, states)
  assert.deepEqual(choices.models.map((m) => [m.value, m.state, m.provider]), [['claude-code:c', 'needs-sign-in', 'claude-code'], ['openai-codex:g', 'ready', 'openai-codex'], ['groq:m', 'unknown', 'groq']])
  assert.deepEqual(groupModels(choices.models).map((g) => g.state), ['ready', 'unknown', 'needs-sign-in'])
  assert.deepEqual(groupModels([]), [])
})

test('the sign-in link: only a recognised https sign-in page is ever opened', () => {
  assert.equal(firstLink('Open this link to sign in:\n\nhttps://auth.openai.com/oauth/authorize?x=1&y=2'), 'https://auth.openai.com/oauth/authorize?x=1&y=2')
  assert.equal(firstLink('no link here'), null)
  for (const good of ['https://auth.openai.com/oauth/authorize?a=b', 'https://github.com/login/device', 'https://claude.ai/oauth/authorize?x=1', 'https://console.anthropic.com/oauth']) assert.equal(isSignInLink(good), true, good)
  for (const bad of ['http://auth.openai.com/x', 'https://evil.example/auth.openai.com', 'https://auth.openai.com.evil.example/x', 'https://github.com/someone/repo', `https://user:pw${'@'}auth.openai.com/x`, 'https://auth.openai.com:8443/x', 'file:///C:/x', 'javascript:alert(1)', 'not a url'])
    assert.equal(isSignInLink(bad), false, bad)
  assert.equal(withoutLink('Open this link:\n\nhttps://github.com/login/device\n\nCode: ABCD-1234', 'https://github.com/login/device'), 'Open this link:\n\nCode: ABCD-1234')
})

test('names and the "terminal" refusals Code Puppy gives', () => {
  assert.ok(ACCOUNT_NAME.test('main') && ACCOUNT_NAME.test('work_2-b') && !ACCOUNT_NAME.test('') && !ACCOUNT_NAME.test('has space') && !ACCOUNT_NAME.test('-lead'))
  assert.equal(needsTerminal('Sign in to claude-code in the terminal: /login claude-code.'), true)
  assert.equal(needsTerminal('Connect openrouter in the terminal: /login openrouter.'), true)
  assert.equal(needsTerminal('The local sign-in callback is unavailable'), false)
})

test('the cards: ChatGPT and Copilot and keys in the window; Claude, OpenRouter, vLLM guided', () => {
  const how = Object.fromEntries(PROVIDER_CARDS.map((card) => [card.id, card.connect]))
  assert.deepEqual(how, { chatgpt: 'window', claude: 'guided', copilot: 'window', 'api-key': 'window', openrouter: 'guided', vllm: 'guided' })
  assert.ok(API_KEY_PROVIDERS.filter((p) => p.popular).length >= 5 && API_KEY_PROVIDERS.some((p) => p.id === 'anthropic'))
})
