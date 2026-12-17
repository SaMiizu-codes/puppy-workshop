// Trust is Code Puppy's own /trust: created folders are trusted at once, an existing
// folder is asked about only while undecided, and either answer is Code Puppy's to keep.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ProjectTrust } from '../../src/main/engine/project-trust.js'
import { TrustState, trustStateOf } from '../../src/main/engine/trust.js'

const UNDECIDED = 'This folder is untrusted, as every folder is until you decide.\nC:\\a: this folder and its subfolders.'
const DECLINED = 'This folder is untrusted.\nC:\\a: this folder and its subfolders.'
const TRUSTED = 'This folder is trusted.\nC:\\a: this folder and its subfolders.'

test('the three answers of /trust are told apart, anything else is unknown', () => {
  assert.equal(trustStateOf(UNDECIDED), TrustState.UNDECIDED)
  assert.equal(trustStateOf(DECLINED), TrustState.DECLINED)
  assert.equal(trustStateOf(TRUSTED), TrustState.TRUSTED)
  assert.equal(trustStateOf('Usage: /trust [yes|no]'), TrustState.UNKNOWN)
  assert.equal(trustStateOf(undefined), TrustState.UNKNOWN)
})

function setup({ said = () => ({ text: TRUSTED, level: 'info' }), projects = { p1: { id: 'p1', path: 'C:\\a' }, gone: { id: 'gone', path: 'C:\\b', found: false } } } = {}) {
  const calls = []
  let chats = 0
  const engine = {
    calls,
    newSession: async (folder) => (calls.push(['new', folder]), `chat${++chats}`),
    command: async (id, text) => (calls.push([id, text]), { notice: said(text, id) }),
  }
  return { engine, calls, trust: new ProjectTrust({ engine, projects: { get: (id) => projects[id] ?? null } }) }
}

test('status asks Code Puppy in a chat in the project\u2019s folder and reuses that chat', async () => {
  const { trust, calls } = setup({ said: () => ({ text: UNDECIDED, level: 'info' }) })
  assert.deepEqual(await trust.status('p1'), { state: TrustState.UNDECIDED })
  await trust.status('p1')
  assert.deepEqual(calls, [['new', 'C:\\a'], ['chat1', '/trust'], ['chat1', '/trust']], 'one idle chat, not one per question')
})

test('status is unknown (so nothing is asked) for a missing folder, an unknown project or a silent Code Puppy', async () => {
  const { trust } = setup()
  assert.deepEqual(await trust.status('gone'), { state: TrustState.UNKNOWN })
  assert.deepEqual(await trust.status('nope'), { state: TrustState.UNKNOWN })
  const silent = setup({ said: () => null })
  assert.deepEqual(await silent.trust.status('p1'), { state: TrustState.UNKNOWN })
})

test('her answer: yes sends /trust yes, no sends /trust no, and a refusal is an error she can see', async () => {
  const { trust, calls } = setup({ said: (text) => ({ text: `ok ${text}`, level: 'info' }) })
  assert.deepEqual(await trust.decide('p1', true), { state: TrustState.TRUSTED })
  assert.deepEqual(await trust.decide('p1', false), { state: TrustState.DECLINED })
  assert.deepEqual(calls.filter(([, text]) => text.startsWith('/trust')).map(([, text]) => text), ['/trust yes', '/trust no'])
  const refused = setup({ said: () => ({ text: 'Not allowed.', level: 'error' }) })
  await assert.rejects(() => refused.trust.decide('p1', true), /Not allowed/)
  await assert.rejects(() => refused.trust.decide('gone', true), /isn.t there/)
})

test('a created project is trusted at once; a failure there never breaks creating it', async () => {
  const { trust, calls } = setup()
  await trust.trustCreated({ id: 'new', path: 'C:\\made' })
  assert.deepEqual(calls, [['new', 'C:\\made'], ['chat1', '/trust yes']])
  const broken = setup({ said: () => { throw new Error('boom') } })
  await broken.trust.trustCreated({ id: 'new', path: 'C:\\made' }) // resolves
})

test('after Code Puppy restarts, the old chat is gone: one more try in a new chat', async () => {
  let first = true
  const { trust, calls } = setup({
    said: (text, id) => {
      if (id === 'chat1' && !first) throw new Error('no such chat')
      return { text: TRUSTED, level: 'info' }
    },
  })
  await trust.status('p1')
  first = false
  assert.deepEqual(await trust.status('p1'), { state: TrustState.TRUSTED })
  assert.deepEqual(calls.filter(([a]) => a === 'new').length, 2)
})
