// Plain text for copying: one reply, or a whole chat, with or without the puppy's
// Thoughts. Pure, so it's easy to test. Thoughts are only the notes and steps
// the chat shows (never anything else).

const thoughtLine = (entry) => {
  if (entry.kind === 'thought') return entry.text ? `(thinking) ${entry.text}` : ''
  if (entry.kind === 'reasoning') return entry.text ? `(reasoning) ${entry.text}` : ''
  if (entry.kind === 'tool') return `(step) ${entry.title ?? 'a tool'}`
  if (entry.kind === 'permission') return `(asked) ${entry.title ?? ''}${entry.answerLabel ? ` \u2192 ${entry.answerLabel}` : ''}`
  if (entry.kind === 'error') return `(problem) ${entry.text ?? ''}`
  if (entry.kind === 'stopped') return '(stopped)'
  return ''
}

/** The puppy's Thoughts for one reply, as indented lines ('' when there are none). */
export function thoughtsText(message) {
  return (message.activity ?? []).map(thoughtLine).filter(Boolean).join('\n')
}

const possessive = (name) => (/s$/i.test(name) ? `${name}\u2019` : `${name}\u2019s`)

/** One reply's words (with its Thoughts first, when asked). `puppyName`: from the profile. */
export function replyText(message, { thoughts = false, puppyName = 'Puppy' } = {}) {
  const words = (message.text ?? '').trim()
  const notes = thoughts ? thoughtsText(message) : ''
  return notes ? `${possessive(puppyName)} Thoughts:\n${notes}\n\n${words}` : words
}

/** The whole chat, oldest first: "You:" and "<puppy>:" turns, optionally with Thoughts. */
export function conversationText(messages, { thoughts = false, title = '', puppyName = 'Puppy' } = {}) {
  const parts = title ? [`# ${title}`] : []
  for (const message of messages) {
    if (message.role === 'user') {
      const extras = [...(message.pictures ?? []).map(() => '[picture]'), ...(message.dropped ?? []).map((item) => `[dropped: ${item.name}]`)]
      parts.push(`You:\n${[message.text, ...extras].filter(Boolean).join('\n')}`)
    } else if (message.role === 'puppy') {
      const note = message.phase === 'stopped' ? '\n(stopped)' : message.phase === 'failed' ? `\n(didn\u2019t finish: ${message.error ?? ''})` : ''
      parts.push(`${puppyName}:\n${replyText(message, { thoughts, puppyName })}${note}`)
    }
  }
  return parts.join('\n\n')
}

// ---------- how the puppy's Thoughts show: folded (default), open, or hidden ----------

export const THOUGHTS_SHOWN = Object.freeze(['folded', 'open', 'hidden'])
const KEY = 'workshop.thoughts'
const CHANGED = 'workshop-thoughts-shown'

export function thoughtsShown() {
  try {
    const saved = window.localStorage.getItem(KEY)
    return THOUGHTS_SHOWN.includes(saved) ? saved : 'folded'
  } catch {
    return 'folded'
  }
}

export function setThoughtsShown(value) {
  if (!THOUGHTS_SHOWN.includes(value)) return
  try {
    window.localStorage.setItem(KEY, value)
  } catch {}
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: value }))
}

/** Call `listener(value)` whenever the preference changes; returns the unsubscribe. */
export function onThoughtsShown(listener) {
  const handler = (event) => listener(event.detail)
  window.addEventListener(CHANGED, handler)
  return () => window.removeEventListener(CHANGED, handler)
}
