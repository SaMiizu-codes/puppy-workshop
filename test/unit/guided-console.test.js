// The guided terminal sign-in (Claude Code, OpenRouter, vLLM): Code Puppy's own window, one command on the clipboard,
// and Code Puppy itself (never a credential file) saying when it worked.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GUIDED_COMMANDS, GuidedSignIn, launchConsole } from '../../src/main/providers/guided-console.js'

const EXE = 'C:\\Users\\Someone\\.local\\bin\\code-puppy.exe'
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

test('the console is opened with `start`, with the program path checked and quoted, in the profile it was given', () => {
  const calls = []
  const child = { on: () => {}, unref: () => calls.push('unref') }
  launchConsole({ exe: EXE, env: { XDG_DATA_HOME: 'C:\\profile' }, spawn: (...args) => (calls.push(args), child), platform: 'win32', exists: () => true })
  const [command, args, options] = calls[0]
  assert.equal(command, 'cmd.exe')
  assert.deepEqual(args, ['/d', '/s', '/c', `start "Code Puppy sign-in" "${EXE}"`])
  assert.deepEqual([options.detached, options.stdio, options.windowsVerbatimArguments, options.env.XDG_DATA_HOME], [true, 'ignore', true, 'C:\\profile'])
  assert.equal(calls.at(-1), 'unref', 'the Workshop does not wait for it or own it')
})

test('it refuses what could change the command line, or a program that is not there, or a computer that is not Windows', () => {
  const spawn = () => assert.fail('must not start anything')
  for (const exe of ['C:\\x" & calc & "y.exe', 'C:\\100%\\code-puppy.exe', 'C:\\a|b.exe', '', null]) assert.throws(() => launchConsole({ exe, env: {}, spawn, platform: 'win32', exists: () => true }), /couldn.t be found/)
  assert.throws(() => launchConsole({ exe: EXE, env: {}, spawn, platform: 'win32', exists: () => false }), /couldn.t be found/)
  assert.throws(() => launchConsole({ exe: EXE, env: {}, spawn, platform: 'linux', exists: () => true }), /Windows console/)
})

function guide({ connectedAfter = 2, giveUpMs = 5000 } = {}) {
  const log = { launched: 0, copied: [], checks: 0 }
  const signIn = new GuidedSignIn({
    launch: () => (log.launched += 1),
    clipboard: { writeText: (text) => log.copied.push(text) },
    isConnected: async () => ++log.checks >= connectedAfter,
    pollMs: 10,
    giveUpMs,
  })
  const states = []
  signIn.on('guided-signin', (view) => states.push(view.state))
  return { signIn, log, states }
}

test('Claude: the command is copied, the window opens, and the card turns to done by itself when Code Puppy says it is signed in', async () => {
  const { signIn, log, states } = guide({ connectedAfter: 3 })
  const view = await signIn.start('claude')
  assert.deepEqual([view.active, view.state, view.command], [true, 'waiting', '/login claude-code'])
  assert.deepEqual(log.copied, ['/login claude-code'])
  assert.equal(log.launched, 1)
  await wait(120)
  assert.deepEqual(states, ['waiting', 'done'])
  assert.equal(signIn.view.active, false)
  assert.ok(log.checks >= 3)
})

test('it gives up after a while and says so, and stopping is possible at any time', async () => {
  const slow = guide({ connectedAfter: 1e9, giveUpMs: 60 })
  await slow.signIn.start('openrouter')
  await wait(200)
  assert.equal(slow.signIn.view.state, 'timeout')
  assert.deepEqual(slow.log.copied, ['/login openrouter'])

  const stopped = guide({ connectedAfter: 1e9 })
  await stopped.signIn.start('vllm')
  stopped.signIn.cancel()
  const checks = stopped.log.checks
  await wait(80)
  assert.equal(stopped.log.checks, checks, 'no more watching')
  assert.equal(stopped.signIn.view.state, 'cancelled')
  stopped.signIn.dismiss()
  assert.equal(stopped.signIn.view.state, 'idle')
})

test('the command can be put on the clipboard again', async () => {
  const { signIn, log } = guide({ connectedAfter: 1e9 })
  await signIn.start('claude')
  signIn.recopy()
  assert.deepEqual(log.copied, ['/login claude-code', '/login claude-code'])
  signIn.cancel()
})

test('an unknown provider is refused, and a window that cannot open says why', async () => {
  const { signIn } = guide()
  await assert.rejects(() => signIn.start('anthropic'), /isn.t one/)
  const failing = new GuidedSignIn({ launch: () => { throw new Error('boom') }, clipboard: { writeText() {} }, isConnected: async () => false })
  await assert.rejects(() => failing.start('claude'), /boom/)
  assert.deepEqual([failing.view.active, failing.view.state], [false, 'failed'])
  assert.deepEqual(Object.keys(GUIDED_COMMANDS).sort(), ['claude', 'openrouter', 'vllm'])
})
