// A message Code Puppy drops without a word (the chat goes busy, then idle, no turn
// starts) becomes a failed turn with a reason, instead of an endless "thinking".
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { SILENT_END_GRACE_MS, watchForSilentEnd } from '../../src/main/engine/silent-end.js'
import { SILENT_END_NOTICE, friendlyError } from '../../src/shared/friendly-errors.js'

const turnOf = (extra = {}) => {
  const finished = []
  return { id: 'chat', command: null, started: false, items: new Map(), finish: (outcome) => finished.push(outcome), finished, ...extra }
}
const live = (busy) => [{ id: 'other', busy: true }, { id: 'chat', busy }]

test('busy then idle with nothing shown: the turn fails with a reason once the grace has passed', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const turn = turnOf()
    watchForSilentEnd(turn, live(true))
    watchForSilentEnd(turn, live(false))
    mock.timers.tick(SILENT_END_GRACE_MS - 1)
    assert.equal(turn.finished.length, 0, 'a late turn-ended still gets its chance')
    mock.timers.tick(1)
    assert.deepEqual(turn.finished, [{ stopReason: 'refusal', usage: null, failureNotice: SILENT_END_NOTICE }])
    assert.equal(friendlyError(turn.finished[0].failureNotice).kind, 'silent-end')
  } finally {
    mock.timers.reset()
  }
})

test('a turn that started, showed something, or is a command is left alone', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const started = turnOf({ started: true })
    const shown = turnOf({ items: new Map([['a1', { kind: 'assistant' }]]) })
    const command = turnOf({ command: '/model x' })
    for (const turn of [started, shown, command]) {
      watchForSilentEnd(turn, live(true))
      watchForSilentEnd(turn, live(false))
    }
    mock.timers.tick(SILENT_END_GRACE_MS * 2)
    for (const turn of [started, shown, command]) assert.equal(turn.finished.length, 0)
  } finally {
    mock.timers.reset()
  }
})

test('idle before it ever went busy, or busy again before the grace ends: nothing fails', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const never = turnOf()
    watchForSilentEnd(never, live(false))
    const resumed = turnOf()
    watchForSilentEnd(resumed, live(true))
    watchForSilentEnd(resumed, live(false))
    watchForSilentEnd(resumed, live(true))
    mock.timers.tick(SILENT_END_GRACE_MS * 2)
    assert.equal(never.finished.length, 0)
    assert.equal(resumed.finished.length, 0)
    watchForSilentEnd(null, live(false)) // no turn open at all
  } finally {
    mock.timers.reset()
  }
})
