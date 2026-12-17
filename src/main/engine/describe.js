// How the engine's things are described to the rest of the Workshop: a tool step as the
// Thoughts recorder wants it, a native question as the window's dialog wants it, a
// command's form as plain text, a saved transcript as replay entries. Pure.
/** "Plan mode is on…" / "Plan mode on: …" → true; "… off…" → false; anything else null (Code Puppy's own words, runtime/plan_mode.py). */
export function planStateOf(text) {
  const match = /^Plan mode (?:is )?(on|off)\b/.exec(String(text ?? ''))
  return match ? match[1] === 'on' : null
}

const TOOL_KINDS = Object.freeze({
  run_command: 'execute',
  start_command: 'execute',
  shell: 'execute',
  write_file: 'edit',
  edit_file: 'edit',
  delete_file: 'delete',
  move_file: 'move',
  read_file: 'read',
  grep: 'search',
  search_files: 'search',
  find_files: 'search',
  list_directory: 'search',
  list_files: 'search',
  glob: 'search',
})
export const TOOL_STATUS = Object.freeze({ running: 'in_progress', done: 'completed', error: 'failed', interrupted: 'failed' })
const APPROVAL_KINDS = Object.freeze({ command: 'execute', write: 'edit' })

const parseArgs = (args) => {
  if (args && typeof args === 'object') return args
  try {
    const parsed = JSON.parse(args || '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/** A tool step as the Thoughts recorder wants it: { title, kind, command, paths }. */
export function describeTool(name, args) {
  const input = parseArgs(args)
  const path = input.path ?? input.file_path ?? input.directory ?? null
  const command = typeof input.command === 'string' ? input.command : ''
  const kind = TOOL_KINDS[name] ?? (name === 'run_code' ? 'execute' : 'other')
  const title =
    command ||
    (name === 'write_file' && path ? `Write ${path}` : '') ||
    (name === 'edit_file' && path ? `Edit ${path}` : '') ||
    (name === 'read_file' && path ? `Read ${path}` : '') ||
    (typeof input.pattern === 'string' ? `Search for \u201c${input.pattern}\u201d` : '') ||
    (name === 'run_code' ? 'Run code' : '') ||
    name ||
    'A tool'
  return { title, kind, command, paths: typeof path === 'string' ? [path] : [] }
}

/** A question for the window: the engine's own question, plus the few words the old popup shows. */
export function permissionRequestOf(sessionId, question) {
  const first = question.questions[0] ?? { header: '', question: '', options: [] }
  const approval = question.approval
  const optionKind = (label) => (label === 'Deny' ? 'reject_once' : label === 'Approve for this session' ? 'allow_always' : 'allow_once')
  return {
    id: question.id,
    sessionId,
    questionKind: question.kind, // approval | plan | question
    title: approval ? approval.subject || approval.tool : first.question,
    kind: approval ? APPROVAL_KINDS[approval.action] ?? 'other' : question.kind,
    detail: approval?.diff?.diff || (approval?.action === 'command' ? approval.subject : '') || '',
    notes: [approval?.reason, question.asker ? `Asked by ${question.asker}` : ''].filter(Boolean),
    options: first.options.map((option) => ({ id: option.label, label: option.label, kind: optionKind(option.label), description: option.description })),
    questions: question.questions,
  }
}

/** A summary of a command's form, for a command typed bare (e.g. `/permissions`). */
export function formSummary(menu, form) {
  const lines = [`**${form?.title ?? `/${menu}`}**`]
  for (const field of form?.fields ?? []) {
    const choices = (field.choices ?? []).map((choice) => choice.value).filter(Boolean)
    lines.push(`- ${field.label}: \`${field.value ?? ''}\`${choices.length ? ` (choices: ${choices.join(', ')})` : ''}`)
    if (field.description) lines.push(`  ${field.description}`)
  }
  lines.push('', `Type \`/${menu} VALUE\` to change it.`)
  return lines.join('\n')
}

/** Saved items as the replay transcript activity/restore.js expects. */
export function transcriptOf(items) {
  const transcript = []
  const puppyEntry = () => {
    const last = transcript.at(-1)
    if (last?.role === 'puppy') return last
    const entry = { role: 'puppy', text: '', activity: [] }
    transcript.push(entry)
    return entry
  }
  for (const item of items ?? []) {
    if (item.kind === 'user') transcript.push({ role: 'user', text: item.text, ...(item.images?.length ? { imageIds: item.images } : {}) })
    else if (item.kind === 'assistant') puppyEntry().text += item.text
    else if (item.kind === 'thinking') puppyEntry().activity.push({ kind: 'thought', text: item.text })
    else if (item.kind === 'tool') puppyEntry().activity.push({ kind: 'tool', title: describeTool(item.tool?.name, item.tool?.args).title })
  }
  return transcript
}
