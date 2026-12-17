// Code Puppy can drop a message without a word: the chat goes busy, then idle,
// and no turn ever starts (seen when a plugin clash fails the run on the spot).
// A prompt whose chat did that is a failed turn, not an endless "thinking".
import { SILENT_END_NOTICE } from '../../shared/friendly-errors.js'

/** How long a chat may sit idle, with no turn started and no answer, before its message is taken as failed (events can arrive out of order). */
export const SILENT_END_GRACE_MS = 1500

const answered = (turn) => turn.started || turn.items.size > 0

/**
 * Feed the engine's `live` list ([{ id, busy }]) to the open turn. Once the
 * turn's chat has been busy and is idle again with nothing to show, the turn
 * is finished as failed after a short grace. Commands are left alone: they
 * have their own quiet timer.
 */
export function watchForSilentEnd(turn, sessions) {
  if (!turn || turn.command) return
  const chat = sessions.find((entry) => entry.id === turn.id)
  if (!chat) return
  if (chat.busy) {
    turn.sawBusy = true
    clearTimeout(turn.silentTimer)
    return
  }
  if (!turn.sawBusy || answered(turn)) return
  clearTimeout(turn.silentTimer)
  turn.silentTimer = setTimeout(() => {
    if (!answered(turn)) turn.finish({ stopReason: 'refusal', usage: null, failureNotice: SILENT_END_NOTICE })
  }, SILENT_END_GRACE_MS)
}
