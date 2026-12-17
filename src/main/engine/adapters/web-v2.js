// Code Puppy's web protocol 2 (pydantic-ai-pax 0.81, `builtin_plugins/web/
// protocol.py`), translated to the Workshop's own engine-neutral events. The
// ONLY file that knows the engine's wire shapes: a protocol change means a
// new adapter next to this one, not changes all over the Workshop.
//
// Workshop events (everything carries `sessionId` when it is about one):
//   snapshot        { session: { id, title, workspace }, running, items, status, questions, queue, version }
//   item            { item }                       a new transcript item
//   delta           { itemId, text }               more answer or thinking text
//   tool-args       { itemId, args }               a code cell's complete arguments
//   tool-output     { itemId, text }               more of what a command printed
//   tool-done       { itemId, text, state }
//   shell-done      { itemId, exitCode }
//   diff            { itemId, diff: { path, diff, truncated } }
//   sub-call        { itemId, call } / sub-call-output { itemId, callId, text } / sub-call-done { itemId, callId, text, state }
//   turn-started    { prompt }                     prompt: an item, or null
//   turn-ended      { outcome, error, usage }      outcome: completed | failed | cancelled
//   status          { status }
//   question        { question }                   see questionOf()
//   question-closed { id }
//   notice          { text, level, command, usage }
//   queue           { items: [{ id, text, steerable }] }
//   title           { title }
//   sessions-changed / plugins-changed / settings-changed
//   live            { sessions: [{ id, state, busy, title, workspace }] }
//   dialog          { dialog } / dialog-shown { id, text } / dialog-closed { id }
//   task            { task }
//   update          { update }                     the engine's own /update progress
//   other           { raw }                        anything this adapter doesn't know (ignored by the window)

export const ADAPTER_ID = 'web-v2'

/** The snapshot fields this adapter relies on: if the engine's snapshot lacks one, it speaks something else. */
export const SNAPSHOT_FIELDS = Object.freeze(['type', 'session', 'items', 'running', 'status', 'questions'])

/** Does this snapshot look like protocol 2? (compat.js `shapeOk`) */
export const looksLikeSnapshot = (snapshot) =>
  Boolean(snapshot && typeof snapshot === 'object' && snapshot.type === 'snapshot') &&
  SNAPSHOT_FIELDS.every((field) => field in snapshot) &&
  Array.isArray(snapshot.items) &&
  typeof snapshot.session?.id === 'string'

/** One transcript item, in the Workshop's words. */
export function itemOf(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (raw.kind === 'turn') {
    return { id: raw.id, kind: 'turn', outcome: raw.outcome ?? 'completed', error: raw.error ?? null, usage: usageOf(raw.usage), seconds: raw.seconds ?? null }
  }
  const item = {
    id: raw.id,
    kind: raw.kind, // user | assistant | thinking | tool
    text: raw.text ?? '',
    images: Array.isArray(raw.images) ? raw.images : [],
    runId: raw.run_id ?? null,
    byUser: raw.by_user === true,
  }
  if (raw.kind === 'tool') {
    item.tool = {
      name: raw.name ?? '',
      args: raw.args ?? '',
      state: raw.state ?? 'done', // running | done | error | interrupted
      output: raw.output ?? '',
      exitCode: raw.exit_code ?? null,
      diffs: (raw.diffs ?? []).map(diffOf),
      calls: (raw.calls ?? []).map(subCallOf),
    }
  }
  return item
}

const diffOf = (raw) => ({ path: raw?.path ?? '', diff: raw?.diff ?? '', truncated: raw?.truncated === true })
const subCallOf = (raw) => ({ id: raw?.id, name: raw?.name ?? '', args: raw?.args ?? '', state: raw?.state ?? 'running', text: raw?.text ?? '', output: raw?.output ?? '' })
const usageOf = (raw) => (raw ? { inputTokens: raw.input_tokens ?? 0, outputTokens: raw.output_tokens ?? 0, requests: raw.requests ?? 0 } : null)

/** Code Puppy sends the cost as a decimal string (`str(Decimal)`); a number, or null when it isn't a usable one. */
const costOf = (raw) => {
  const cost = raw == null || raw === '' ? NaN : Number(String(raw).replace(/^\$/, ''))
  return Number.isFinite(cost) ? cost : null
}

/**
 * One of Code Puppy's own dialogs (what a settings action asks while it runs: a choice, a typed answer,
 * a yes/no, some text to read, or a waiting screen with a sign-in link). Only what is needed to draw it:
 * a dialog never carries an answer, and a `secret` one is typed in the secure window, never here.
 */
export function dialogOf(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null
  const text = (value, max = 4000) => String(value ?? '').slice(0, max)
  return {
    id: raw.id,
    kind: ['choose', 'text', 'confirm', 'wait', 'view'].includes(raw.kind) ? raw.kind : 'view',
    title: text(raw.title, 300),
    description: text(raw.description),
    options: (raw.options ?? []).slice(0, 200).map((o) => ({ value: text(o?.value, 300), label: text(o?.label || o?.value, 300), description: text(o?.description, 600) })),
    current: raw.current ?? null,
    label: text(raw.label, 200),
    placeholder: text(raw.placeholder, 200),
    initial: raw.secret ? '' : text(raw.initial, 400),
    secret: raw.secret === true,
    multiline: raw.multiline === true,
    yes: text(raw.yes, 100),
    no: text(raw.no, 100),
    shown: text(raw.shown),
    text: text(raw.text, 20_000),
  }
}

/** The status row: model, activity, permission mode, code mode, context and cost. */
export function statusOf(raw) {
  if (!raw) return null
  return {
    model: raw.model ?? '',
    activity: raw.activity ?? '',
    permissions: raw.permissions ?? null, // full | auto | read-only
    codeMode: raw.code_mode ?? null,
    speculation: raw.speculation ?? null,
    contextTokens: raw.context_tokens ?? null,
    contextWindow: raw.context_window ?? null,
    cost: costOf(raw.cost),
    costIsLowerBound: raw.cost_is_lower_bound === true,
    streamedTokens: raw.streamed_tokens ?? 0,
    outputTokens: raw.output_tokens ?? null,
    run: usageOf(raw.run),
  }
}

/**
 * An open question, exactly as the engine asks it. `kind`:
 *   approval   a held tool call (`approval` has tool, action, subject, reason, diff)
 *   plan       plan approval (`needs_user_approval` without a tool)
 *   question   the model's ask_user_question
 * The options are the engine's own, untouched: the window shows them all
 * (Approve / Approve for this session / Deny...) and a free-text answer.
 */
export function questionOf(raw) {
  if (!raw) return null
  const kind = raw.approval ? 'approval' : raw.needs_user_approval ? 'plan' : 'question'
  return {
    id: raw.id,
    kind,
    asker: raw.asker ?? null,
    needsUser: raw.needs_user_approval === true,
    questions: (raw.questions ?? []).map((q) => ({
      header: q.header,
      question: q.question,
      multiSelect: q.multi_select === true,
      options: (q.options ?? []).map((o) => ({ label: o.label, description: o.description ?? '' })),
    })),
    approval: raw.approval
      ? {
          tool: raw.approval.tool,
          action: raw.approval.action, // command | write | tool | (newer: anything)
          subject: raw.approval.subject ?? '',
          reason: raw.approval.reason ?? '',
          diff: raw.approval.diff ? diffOf(raw.approval.diff) : null,
        }
      : null,
  }
}

/** A delegated task (a sub-agent's run): who, on which model, what it is doing, what its model requests reported. */
export function taskOf(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null
  return {
    id: raw.id,
    parentId: raw.parent_id ?? null,
    agent: raw.agent ?? '',
    model: raw.model ?? null,
    prompt: String(raw.prompt ?? '').slice(0, 300),
    status: raw.status === 'finished' ? 'finished' : 'running',
    outcome: raw.outcome ?? null,
    background: raw.background === true,
    activity: raw.activity ?? '',
    usage: usageOf(raw.usage),
    startedAt: raw.started_at ?? null,
    finishedAt: raw.finished_at ?? null,
  }
}

const queueOf = (raw) => (raw ?? []).map((entry) => ({ id: entry.id, text: entry.text, steerable: entry.kind === 'prompt' || entry.kind === undefined }))

export function snapshotOf(raw) {
  return {
    session: { id: raw.session.id, title: raw.session.title ?? null, workspace: raw.session.workspace ?? '' },
    running: raw.running === true,
    items: (raw.items ?? []).map(itemOf).filter(Boolean),
    status: statusOf(raw.status),
    questions: (raw.questions ?? []).map(questionOf),
    queue: queueOf(raw.queue),
    tasks: (raw.tasks ?? []).map(taskOf).filter(Boolean),
    version: raw.version ?? '',
    replaces: raw.replaces ?? null,
  }
}

/** One engine message as a Workshop event (never null: unknown ones become `other`). */
export function toWorkshopEvent(message) {
  const sessionId = message?.session ?? undefined
  const event = (type, fields) => (sessionId === undefined ? { type, ...fields } : { type, sessionId, ...fields })
  switch (message?.type) {
    case 'snapshot': {
      const snapshot = snapshotOf(message)
      return { type: 'snapshot', sessionId: snapshot.session.id, ...snapshot }
    }
    case 'item':
      return event('item', { item: itemOf(message.item) })
    case 'text_delta':
      return event('delta', { itemId: message.id, text: message.text ?? '' })
    case 'args_delta':
      return event('args-delta', { itemId: message.id, text: message.text ?? '' })
    case 'tool_args':
      return event('tool-args', { itemId: message.id, args: message.args ?? '' })
    case 'tool_output':
      return event('tool-output', { itemId: message.id, text: message.text ?? '' })
    case 'tool_done':
      return event('tool-done', { itemId: message.id, text: message.text ?? '', state: message.state ?? 'done' })
    case 'shell_done':
      return event('shell-done', { itemId: message.id, exitCode: message.exit_code ?? null })
    case 'diff':
      return event('diff', { itemId: message.id, diff: diffOf(message.diff) })
    case 'sub_call':
      return event('sub-call', { itemId: message.id, call: subCallOf(message.call) })
    case 'sub_call_output':
      return event('sub-call-output', { itemId: message.id, callId: message.call_id, text: message.text ?? '' })
    case 'sub_call_done':
      return event('sub-call-done', { itemId: message.id, callId: message.call_id, text: message.text ?? '', state: message.state ?? 'done' })
    case 'turn_started':
      return event('turn-started', { prompt: message.item ? itemOf(message.item) : null })
    case 'turn_ended':
      return event('turn-ended', { outcome: message.outcome ?? 'completed', error: message.error ?? null, usage: usageOf(message.usage) })
    case 'status':
      return event('status', { status: statusOf(message.status) })
    case 'question':
      return event('question', { question: questionOf(message.questions) })
    case 'question_closed':
      return event('question-closed', { id: message.id })
    case 'notice':
      return event('notice', { text: message.text ?? '', level: message.level ?? 'info', command: message.command ?? null, usage: message.usage ?? null })
    case 'queue':
      return event('queue', { items: queueOf(message.queue) })
    case 'title':
      return event('title', { title: message.title ?? null })
    case 'sessions':
      return event('sessions-changed', {})
    case 'plugins':
      return event('plugins-changed', {})
    case 'settings':
      return event('settings-changed', {})
    case 'live':
      return event('live', {
        sessions: (message.sessions ?? []).map((s) => ({ id: s.id, state: s.state, busy: s.busy === true, title: s.title ?? null, workspace: s.workspace ?? '' })),
      })
    case 'dialog':
      return event('dialog', { dialog: dialogOf(message.dialog) })
    case 'dialog_shown':
      return event('dialog-shown', { id: message.id, text: message.text ?? '' })
    case 'dialog_closed':
      return event('dialog-closed', { id: message.id })
    case 'task':
      return event('task', { task: taskOf(message.task) })
    case 'update':
      return event('update', { update: message.update ?? null })
    default:
      return event('other', { raw: message })
  }
}

/**
 * The sidebar's saved sessions (`GET /api/sessions`), flattened:
 * [{ id, title, workspace, project, updatedAt, createdAt, archived, raw }].
 */
export function sessionsOf(projects) {
  const rows = []
  for (const project of projects ?? []) {
    for (const worktree of project.worktrees ?? []) {
      for (const session of worktree.sessions ?? []) {
        rows.push({
          id: session.id,
          title: session.title ?? null,
          workspace: session.workspace ?? worktree.root ?? project.folder,
          project: project.folder,
          updatedAt: session.updated_at ?? null,
          createdAt: session.created_at ?? null,
          archived: session.archived === true,
          missing: worktree.missing === true,
        })
      }
    }
  }
  return rows
}

/**
 * The answer body for a question (`POST …/questions/ID`): `choices` maps each
 * question's header to the picked labels; `custom` maps a header to typed
 * text (for an approval, typed text denies with that reason); `decline`
 * answers nothing (null), as the engine's own Escape does.
 */
export function answerBody({ choices = {}, custom = {}, decline = false } = {}) {
  if (decline) return { answers: null }
  const headers = new Set([...Object.keys(choices), ...Object.keys(custom)])
  return {
    answers: [...headers].map((header) =>
      custom[header] !== undefined && custom[header] !== '' ? { header, custom: String(custom[header]) } : { header, selected: [...(choices[header] ?? [])] },
    ),
  }
}

/** The Changes panel's answer (`GET …/changes`), in the Workshop's words. */
export function changesOf(raw) {
  return {
    scope: raw?.scope ?? 'session',
    base: raw?.base ?? null,
    note: raw?.note ?? null,
    omitted: raw?.omitted ?? 0,
    files: (raw?.files ?? []).map((file) => ({
      path: file.path,
      status: file.status, // added | modified | deleted | renamed ...
      added: file.added ?? 0,
      removed: file.removed ?? 0,
      diff: diffOf(file.diff),
      note: file.note ?? null,
    })),
  }
}

/** A repository's state (`GET …/git`), or null outside Git. */
export function gitStatusOf(raw) {
  if (!raw) return null
  return {
    branch: raw.branch ?? null,
    upstream: raw.upstream ?? null,
    ahead: raw.ahead ?? 0,
    behind: raw.behind ?? 0,
    files: (raw.files ?? []).map((file) => ({ path: file.path, status: file.status, original: file.original ?? null })),
    defaultBranch: raw.default_branch === true,
    push: raw.push ?? null, // why it can't be pushed; null when it can
  }
}

/** Route helpers: one place for every path this adapter calls. */
export const routes = Object.freeze({
  state: (id) => `/api/sessions/${encodeURIComponent(id)}/state`,
  input: (id) => `/api/sessions/${encodeURIComponent(id)}/input`,
  interrupt: (id) => `/api/sessions/${encodeURIComponent(id)}/interrupt`,
  steer: (id) => `/api/sessions/${encodeURIComponent(id)}/steer`,
  queued: (id, inputId) => `/api/sessions/${encodeURIComponent(id)}/queue/${encodeURIComponent(inputId)}`,
  rewind: (id, runId) => `/api/sessions/${encodeURIComponent(id)}/rewind/${encodeURIComponent(runId)}`,
  complete: (id, text) => `/api/sessions/${encodeURIComponent(id)}/complete?text=${encodeURIComponent(text)}`,
  files: (id, q) => `/api/sessions/${encodeURIComponent(id)}/files?q=${encodeURIComponent(q)}`,
  model: (id) => `/api/sessions/${encodeURIComponent(id)}/model`,
  question: (id, questionId) => `/api/sessions/${encodeURIComponent(id)}/questions/${encodeURIComponent(questionId)}`,
  image: (id, imageId) => `/api/sessions/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`,
  changes: (id, scope = 'session') => `/api/sessions/${encodeURIComponent(id)}/changes?scope=${encodeURIComponent(scope)}`,
  git: (id) => `/api/sessions/${encodeURIComponent(id)}/git`,
  gitDraft: (id) => `/api/sessions/${encodeURIComponent(id)}/git/commit/draft`,
  gitCommit: (id) => `/api/sessions/${encodeURIComponent(id)}/git/commit`,
  gitPush: (id) => `/api/sessions/${encodeURIComponent(id)}/git/push`,
  commandAction: (name, key) => `/api/commands/${encodeURIComponent(name)}/fields/${encodeURIComponent(key)}/action`,
  dialog: (id) => `/api/dialogs/${encodeURIComponent(id)}`,
  commandFields: (id, name) => `/api/sessions/${encodeURIComponent(id)}/commands/${encodeURIComponent(name)}/fields`,
  sessions: (q = '', archived = false) => `/api/sessions?q=${encodeURIComponent(q)}${archived ? '&include_archived=true' : ''}`,
  newSession: () => '/api/sessions/new',
  transcript: (id) => `/api/sessions/${encodeURIComponent(id)}`,
  open: (id) => `/api/sessions/${encodeURIComponent(id)}/open`,
  rename: (id) => `/api/sessions/${encodeURIComponent(id)}/rename`,
  fork: (id) => `/api/sessions/${encodeURIComponent(id)}/fork`,
  archive: (id) => `/api/sessions/${encodeURIComponent(id)}/archive`,
  unarchive: (id) => `/api/sessions/${encodeURIComponent(id)}/unarchive`,
  remove: (id) => `/api/sessions/${encodeURIComponent(id)}`,
  models: () => '/api/models',
  plugins: () => '/api/plugins',
  defaultState: () => '/api/state',
})
