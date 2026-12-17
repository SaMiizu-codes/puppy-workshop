/**
 * Ask the main process for something, and ALWAYS get an answer back.
 *
 * Main answers every call with a plain { ok, ... }, but the call itself can
 * still go wrong on the way: the invoke can be rejected, or its reply can
 * simply never arrive (seen once on a first launch: the chat list never came,
 * and the window sat on "Finding that chat..." for good). Here, both become
 * { ok: false, message: fallback }, which the screen shows with "Try again".
 *
 * `timeoutMs` (optional) gives up on an answer that never comes. Only use it
 * for calls that are safe to repeat while the first one may still be running
 * (like listing chats). An answer that turns up after giving up is ignored.
 */
export async function askMain(call, { fallback, timeoutMs = null }) {
  let timer
  const gaveUp = new Promise((resolve) => {
    if (timeoutMs !== null) timer = setTimeout(() => resolve({ ok: false, message: fallback }), timeoutMs)
  })
  const asked = (async () => call())().catch(() => ({ ok: false, message: fallback }))
  try {
    return await Promise.race([asked, gaveUp])
  } finally {
    clearTimeout(timer)
  }
}
