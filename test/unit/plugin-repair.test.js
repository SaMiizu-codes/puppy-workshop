// Code Puppy 1.0.6 ships the `agents` plugin on, which makes every chat end without an
// answer. The Workshop switches it off with Code Puppy's own /plugins command, and says so.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { repairPlugins } from '../../src/main/engine/plugin-repair.js'

const engineWith = (plugins, { notice = { text: 'Disabled agents.', level: 'info' }, fail = null } = {}) => {
  const commands = []
  return {
    commands,
    plugins: async () => {
      if (fail) throw fail
      return plugins
    },
    defaultSessionId: async () => 'default',
    command: async (id, text) => (commands.push([id, text]), { notice }),
  }
}

test('agents on: it is disabled with /plugins disable and the note says what happened', async () => {
  const engine = engineWith([{ name: 'agents', status: 'on' }, { name: 'coder', status: 'on' }])
  const note = await repairPlugins(engine)
  assert.deepEqual(engine.commands, [['default', '/plugins disable agents']])
  assert.match(note, /agents/)
  assert.match(note, /switched it off/)
})

test('agents already off, or not there: nothing is touched and nothing is said', async () => {
  for (const plugins of [[{ name: 'agents', status: 'off' }], [{ name: 'coder', status: 'on' }], []]) {
    const engine = engineWith(plugins)
    assert.equal(await repairPlugins(engine), '')
    assert.deepEqual(engine.commands, [])
  }
})

test('a refused or failed repair says nothing was fixed, and never throws', async () => {
  const refused = engineWith([{ name: 'agents', status: 'on' }], { notice: { text: 'No.', level: 'error' } })
  assert.equal(await repairPlugins(refused), '')
  assert.equal(await repairPlugins(engineWith([], { fail: new Error('still waking up') })), '')
})
