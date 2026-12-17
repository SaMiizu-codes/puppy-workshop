// Provider and engine errors, in plain words, with what can be done about
// them. Pure (shared by main and the window), so it is easy to test.
//
// Never decides anything by itself: "switch model" opens the model choice,
// it never switches. A reset time is only shown when the provider's own error
// gave one; nothing is guessed.
//
// friendlyError(raw, { now }) → {
//   kind:      silent-end | usage-limit | auth | overloaded | network | context | no-model | engine | unknown
//   title:     one short line
//   message:   what happened and what to try, in plain words
//   actions:   ['switch-model' | 'sign-in' | 'retry' | 'compact' | 'new-chat' | 'restart' | 'details']
//   resetAt:   ISO time from the provider's error, or null
//   technical: the original text, for "Show details" / "Copy details"
// }

/** What the Workshop reports when Code Puppy ends a reply with no answer and no reason (engine-puppy.js). */
export const SILENT_END_NOTICE = 'Code Puppy ended the reply without an answer and without saying why.'

const RULES = [
  {
    kind: 'silent-end',
    test: /ended the reply without an answer/i,
    title: 'Code Puppy stopped without answering',
    message:
      'Code Puppy ended this reply without an answer and without saying why. Trying again sometimes works. If it keeps happening, restart Code Puppy and check that its plugins are healthy.',
    actions: ['retry', 'restart', 'details'],
  },
  {
    kind: 'usage-limit',
    test: /usage limit|rate[ _-]?limit|\b429\b|quota|too many requests|resource[ _]exhausted|credit balance|insufficient[ _]quota|limit (has been )?reached|out of (credits|usage)/i,
    title: 'The model\u2019s usage limit was reached',
    message:
      'The AI service turned this request down because a usage or rate limit was reached. You can pick another model for this chat, or try again later.',
    actions: ['switch-model', 'retry', 'details'],
  },
  {
    kind: 'auth',
    test: /\b401\b|\b403\b|unauthori[sz]ed|authenticat|invalid[ _-]?(x-)?api[ _-]?key|api key (is )?(missing|invalid|not set)|not signed in|sign[ -]?in (again|required)|log ?in required|(token|session|credentials?) (has |have )?(expired|been revoked)|expired (token|credentials)|refresh token|oauth/i,
    title: 'The model\u2019s sign-in needs attention',
    message:
      'The AI service didn\u2019t accept the sign-in or API key for this model. Sign in again (or check the key), then try again.',
    actions: ['sign-in', 'retry', 'switch-model', 'details'],
  },
  {
    kind: 'context',
    test: /context (length|window)|too many tokens|prompt is too long|maximum context|exceeds? the (model'?s )?(maximum|context)|input is too long/i,
    title: 'This chat is too long for the model',
    message:
      'The conversation no longer fits in what this model can read at once. Compacting the chat keeps its gist and frees room; a new chat starts fresh.',
    actions: ['compact', 'new-chat', 'switch-model', 'details'],
  },
  {
    kind: 'overloaded',
    test: /\b(500|502|503|504|529)\b|overloaded|service unavailable|bad gateway|gateway time-?out|internal server error|server error|temporarily unavailable/i,
    title: 'The AI service is busy or having trouble',
    message: 'The AI service didn\u2019t answer properly just now. This is usually brief: try again in a moment, or pick another model.',
    actions: ['retry', 'switch-model', 'details'],
  },
  {
    kind: 'network',
    test: /connect(ion)?[ _](error|refused|reset|aborted|closed)|timed? ?out|timeout|getaddrinfo|ENOTFOUND|ECONNRESET|ECONNREFUSED|EAI_AGAIN|network (is )?unreachable|no internet|ssl|certificate/i,
    title: 'Couldn\u2019t reach the AI service',
    message: 'The request didn\u2019t get through. Check the internet connection, then try again.',
    actions: ['retry', 'details'],
  },
  {
    kind: 'no-model',
    test: /choose a model|no model (is )?(selected|set|configured)|unknown model|model .*not (found|available|supported)|does not exist/i,
    title: 'No usable model is selected',
    message: 'Code Puppy needs a model it can use. Pick one for this chat, then try again.',
    actions: ['switch-model', 'details'],
  },
  {
    kind: 'engine',
    test: /code puppy (stopped|isn.t running|took longer)|stopped unexpectedly|engine|still waking up/i,
    title: 'Code Puppy stopped',
    message: 'Code Puppy itself stopped or didn\u2019t answer. Restarting it is safe: saved chats stay as they are.',
    actions: ['restart', 'retry', 'details'],
  },
]

const UNKNOWN = {
  kind: 'unknown',
  title: 'Something went wrong with this reply',
  message: 'Code Puppy couldn\u2019t finish this reply. Trying again often works; the details say what it reported.',
  actions: ['retry', 'details'],
}

const ISO = /(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)/

/**
 * The reset time the provider stated, as an ISO string, or null. Understands
 * "resets at <ISO time>", "reset: <ISO>", "retry-after: <seconds>",
 * "try again in <N> seconds/minutes/hours" and "reset(s)_at: <unix seconds>".
 */
export function resetTimeOf(text, now = new Date()) {
  const raw = String(text ?? '')
  const iso = new RegExp(`reset(?:s|_at|s_at)?["']?\\s*(?:at|on|:|=)?\\s*["']?${ISO.source}`, 'i').exec(raw)
  if (iso) {
    const when = new Date(iso[1].replace(' ', 'T'))
    if (!Number.isNaN(when.getTime())) return when.toISOString()
  }
  const epoch = /reset(?:s|_at|s_at)?["']?\s*[:=]\s*["']?(\d{10})\b/i.exec(raw)
  if (epoch) return new Date(Number(epoch[1]) * 1000).toISOString()
  const after = /retry[-_ ]after["']?\s*[:=]?\s*["']?(\d{1,6})\b/i.exec(raw)
  if (after) return new Date(now.getTime() + Number(after[1]) * 1000).toISOString()
  const relative = /try again in (\d{1,5})\s*(second|sec|minute|min|hour|hr)s?\b/i.exec(raw)
  if (relative) {
    const unit = /^h/i.test(relative[2]) ? 3_600_000 : /^m/i.test(relative[2]) ? 60_000 : 1000
    return new Date(now.getTime() + Number(relative[1]) * unit).toISOString()
  }
  return null
}

/** See the header. `raw`: an error message (or anything with `.message`). */
export function friendlyError(raw, { now = new Date() } = {}) {
  const technical = typeof raw === 'string' ? raw : String(raw?.message ?? raw ?? '')
  const rule = RULES.find((candidate) => candidate.test.test(technical)) ?? UNKNOWN
  const resetAt = rule.kind === 'usage-limit' ? resetTimeOf(technical, now) : null
  return { kind: rule.kind, title: rule.title, message: rule.message, actions: [...rule.actions], resetAt, technical }
}
