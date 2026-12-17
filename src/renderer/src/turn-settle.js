/**
 * Waits for the main process's "turn settled" marker before a reply is closed.
 *
 * The puppy's words arrive as events, in order; the answer to a send arrives as an
 * invoke reply, which can overtake them. Main sends a marker down the event
 * channel after every send, so once it's here, every word is too. A safety
 * wait means a lost marker can only ever delay closing the bubble, never hang it.
 */
export const SETTLE_SAFETY_MS = 3000

export function settleWatcher({ safetyMs = SETTLE_SAFETY_MS } = {}) {
  let seen = 0
  const waiting = new Set()
  return {
    /** How many markers have arrived so far: note it just before sending. */
    get seen() {
      return seen
    },
    /** A marker arrived. */
    mark() {
      seen += 1
      for (const waiter of [...waiting]) {
        if (seen > waiter.count) {
          waiting.delete(waiter)
          clearTimeout(waiter.timer)
          waiter.resolve()
        }
      }
    },
    /** Resolves once a marker newer than `count` has arrived (or after the safety wait). */
    after(count) {
      if (seen > count) return Promise.resolve()
      return new Promise((resolve) => {
        const waiter = { count, resolve }
        waiter.timer = setTimeout(() => waiting.delete(waiter) && resolve(), safetyMs)
        waiting.add(waiter)
      })
    },
  }
}
