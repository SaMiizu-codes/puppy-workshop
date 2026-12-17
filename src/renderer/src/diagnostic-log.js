// The "Copy diagnostic log" text: plain, readable, and built ONLY from what
// the Workshop actually saw. Pure, so the preview and the copy are identical.

const PHASE_WORDS = {
  streaming: 'still being written',
  done: 'finished',
  stopped: 'stopped',
  failed: 'did not finish (failed)',
}

const ANSWER_WORDS = { allowed: 'allowed', declined: 'declined', cancelled: 'closed without an answer' }

const pad = (n) => String(n).padStart(2, '0')
const clock = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
const stamp = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${clock(date)}`
const when = (at) => (at ? `[${clock(new Date(at))}]` : '[time not saved]')
const indent = (text) => String(text).split('\n').map((line) => `    ${line}`).join('\n')

function describeEntry(entry, includeThinking, names) {
  switch (entry.kind) {
    case 'thought': {
      if (entry.text === null) return "Thinking note: Code Puppy didn't save this one"
      const where = entry.orderUnsure ? ' (exact position unknown)' : ''
      return includeThinking
        ? `Thinking note${where}:\n${indent(entry.text)}`
        : `Thinking note${where}: not included (${entry.text.length} characters)`
    }
    case 'reasoning': {
      if (entry.text === null) return "Reasoning summary: its text wasn't saved"
      const steps = entry.nextSteps ? `\n    Next steps:\n${indent(entry.nextSteps)}` : ''
      return `Reasoning summary:\n${indent(entry.text)}${steps}`
    }
    case 'tool': {
      const lines = [`Tool: ${entry.title} (${entry.status ?? 'status unknown'})`]
      if (entry.command) lines.push(`    command: ${entry.command}`)
      for (const path of entry.paths ?? []) lines.push(`    file: ${path}`)
      if (entry.problem) lines.push(`    problem: ${entry.problem}`)
      if (entry.detailsMissing) lines.push("    (details weren't saved)")
      return lines.join('\n')
    }
    case 'permission': {
      const answer = entry.answer ? ANSWER_WORDS[entry.answer] ?? entry.answer : 'waiting for an answer'
      const label = entry.answerLabel ? ` ("${entry.answerLabel}")` : ''
      const detail = entry.detail ? `\n    ${entry.detail}` : ''
      return `Permission asked: ${entry.title}: ${answer}${label}${detail}`
    }
    case 'trusted':
      return entry.allowed
        ? `Allowed by Trusted coding (without asking): ${entry.title}\n    rule: ${entry.text}`
        : `Trusted coding asked ${names.owner || 'you'}: ${entry.title}\n    because ${entry.text}`
    case 'error':
      return `Problem:\n${indent(entry.text)}`
    case 'stopped':
      return `${names.owner || 'You'} pressed Stop`
    default:
      return `Something else happened (${entry.kind})`
  }
}

/**
 * Build the log for one of the puppy's replies. `context`:
 *   { project, chatTitle, chatId, replyNumber, message, connection, includeThinking, now }
 */
export function buildDiagnosticLog({ project, chatTitle, chatId, replyNumber, message, connection, includeThinking, now = new Date(), names = { puppy: 'Puppy', owner: '', workshop: 'Workshop' } }) {
  const activity = message.activity ?? []
  const lines = [
    `${names.workshop} diagnostic log`,
    `Made: ${stamp(now)} (this computer\u2019s time)`,
    `Project: ${project?.name ?? 'unknown'}`,
    `Chat: ${chatTitle ? `"${chatTitle}"` : 'new chat (not saved yet)'}${chatId ? ` [${chatId}]` : ''}`,
    `Reply: #${replyNumber}, ${PHASE_WORDS[message.phase] ?? message.phase}`,
    `${names.puppy} status: ${connection.status}${connection.permissionMode ? `, Code Puppy permission mode: ${connection.permissionMode}` : ''}`,
    `Thinking notes: ${includeThinking ? 'included' : 'not included'}`,
  ]
  if (message.error) lines.push(`Shown in the chat: ${message.error}`)
  if (connection.detail) lines.push('Connection details:', indent(connection.detail))
  lines.push('', `Activity, oldest first (${activity.length} ${activity.length === 1 ? 'entry' : 'entries'}):`)
  if (activity.length === 0) lines.push('    (nothing was recorded for this reply)')
  for (const entry of activity) lines.push(`${when(entry.at)} ${describeEntry(entry, includeThinking, names)}`)
  return `${lines.join('\n')}\n`
}
