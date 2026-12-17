import { useCallback, useEffect, useState } from 'react'
import { askMain } from '../ask-main.js'
import { useNames } from '../profile.js'

// What a chat changed, from Code Puppy's own Changes panel: the files of the
// last reply, the whole chat, everything uncommitted, or the branch against
// its base, each with its diff. With Git, the repository too: commit (with a
// message Code Puppy can draft) and push. Windows asks before either.

const SCOPES = [
  ['turn', 'Last reply'],
  ['session', 'This chat'],
  ['uncommitted', 'Uncommitted'],
  ['branch', 'Branch vs base'],
]
const STATUS_WORDS = { added: 'new', modified: 'changed', deleted: 'deleted', renamed: 'renamed', '?': 'new', A: 'new', M: 'changed', D: 'deleted', R: 'renamed', U: 'conflict' }

function DiffView({ diff }) {
  if (!diff?.diff) return null
  return (
    <pre className="changes__diff" data-testid="changes-diff">
      {diff.diff.split('\n').map((line, index) => {
        const kind = line.startsWith('@@') ? 'hunk' : line.startsWith('+') && !line.startsWith('+++') ? 'add' : line.startsWith('-') && !line.startsWith('---') ? 'del' : 'same'
        return (
          <span key={index} className={`changes__line changes__line--${kind}`}>
            {line}
            {'\n'}
          </span>
        )
      })}
      {diff.truncated && <span className="changes__line changes__line--hunk">… (cut short)</span>}
    </pre>
  )
}

function FileRow({ file, onOpen }) {
  const [shown, setShown] = useState(false)
  return (
    <li className="changes__file" data-testid="changes-file" data-path={file.path}>
      <div className="changes__file-row">
        <span className={`changes__status changes__status--${file.status}`}>{STATUS_WORDS[file.status] ?? file.status}</span>
        <button type="button" className="changes__path" title="Open in the editor" onClick={() => onOpen(file.path)}>
          {file.path}
        </button>
        <span className="changes__counts">
          <span className="changes__added">+{file.added}</span> <span className="changes__removed">−{file.removed}</span>
        </span>
        {file.diff?.diff && (
          <button type="button" className="bubble__copy-button" aria-expanded={shown} onClick={() => setShown((open) => !open)} data-testid="changes-toggle">
            {shown ? 'Hide diff' : 'Show diff'}
          </button>
        )}
      </div>
      {file.note && <p className="changes__note">{file.note}</p>}
      {shown && <DiffView diff={file.diff} />}
    </li>
  )
}

function GitBox({ projectId, conversationId, git, onChanged }) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState('')
  const [said, setSaid] = useState('')
  const act = async (what, call) => {
    setBusy(what)
    const answer = await askMain(call, { fallback: `That didn\u2019t work just now.` })
    setBusy('')
    if (!answer.ok) return setSaid(answer.message)
    if (answer.problem) return setSaid(answer.problem)
    if (answer.done === false) return setSaid('Nothing was done.')
    setSaid(answer.message ?? '')
    if (what === 'commit') setMessage('')
    onChanged()
  }
  const draft = async () => {
    setBusy('draft')
    const answer = await askMain(() => window.workshop.gitDraft(projectId, conversationId, null), { fallback: 'Code Puppy couldn\u2019t draft a message just now.' })
    setBusy('')
    if (answer.ok) setMessage(answer.message ?? '')
    else setSaid(answer.message)
  }
  return (
    <section className="changes__git" data-testid="git-box">
      <p className="changes__branch" data-testid="git-branch">
        On <strong>{git.branch ?? 'a detached HEAD'}</strong>
        {git.upstream ? ` (${git.ahead} to push, ${git.behind} to pull)` : git.ahead ? ` (${git.ahead} not pushed)` : ''} · {git.files.length} uncommitted file{git.files.length === 1 ? '' : 's'}
      </p>
      {git.files.length > 0 && (
        <div className="changes__commit">
          <textarea rows={3} placeholder="Commit message" value={message} onChange={(event) => setMessage(event.target.value)} aria-label="Commit message" data-testid="git-message" />
          <div className="changes__actions">
            <button type="button" className="button button--ghost" disabled={Boolean(busy)} onClick={draft} data-testid="git-draft">
              {busy === 'draft' ? 'Drafting\u2026' : 'Draft a message'}
            </button>
            <button
              type="button"
              className="button button--send"
              disabled={Boolean(busy) || !message.trim()}
              onClick={() => act('commit', () => window.workshop.gitCommit(projectId, conversationId, message, null))}
              data-testid="git-commit"
            >
              {busy === 'commit' ? 'Committing\u2026' : 'Commit all'}
            </button>
          </div>
        </div>
      )}
      {git.branch && (
        <button
          type="button"
          className="button button--ghost"
          disabled={Boolean(busy) || Boolean(git.push) || git.ahead === 0}
          title={git.push ?? (git.ahead === 0 ? 'Nothing to push.' : undefined)}
          onClick={() => act('push', () => window.workshop.gitPush(projectId, conversationId, git.defaultBranch))}
          data-testid="git-push"
        >
          {busy === 'push' ? 'Pushing\u2026' : 'Push'}
        </button>
      )}
      {git.push && <p className="changes__note" data-testid="git-push-why">{git.push}</p>}
      {said && (
        <p className="changes__note" role="status" data-testid="git-said">
          {said}
        </p>
      )}
    </section>
  )
}

/** `conversationId`: the chat shown (null: a new chat, nothing changed yet). `refreshSignal` changes after every reply. */
export default function ChangesRoom({ projectId, conversationId, readOnly, refreshSignal, onOpenFile }) {
  const { puppy } = useNames()
  const [scope, setScope] = useState('session')
  const [changes, setChanges] = useState(null)
  const [git, setGit] = useState(null)
  const [problem, setProblem] = useState('')
  const [again, setAgain] = useState(0)
  const refresh = useCallback(() => setAgain((n) => n + 1), [])

  useEffect(() => {
    if (!conversationId || readOnly) return
    let current = true
    setProblem('')
    Promise.all([
      askMain(() => window.workshop.getChanges(projectId, conversationId, scope), { fallback: 'The changes couldn\u2019t be listed just now.' }),
      askMain(() => window.workshop.gitStatus(projectId, conversationId), { fallback: '' }),
    ]).then(([listed, status]) => {
      if (!current) return
      if (listed.ok) setChanges(listed.changes)
      else setProblem(listed.message)
      setGit(status.ok ? status.git : null)
    })
    return () => {
      current = false
    }
  }, [projectId, conversationId, readOnly, scope, refreshSignal, again])

  if (!conversationId || readOnly) {
    return (
      <div className="changes" data-testid="changes-room">
        <p className="changes__note">{readOnly ? 'This chat can only be read, so it has no changes to show.' : `Changes show up here once ${puppy} has worked in this chat.`}</p>
      </div>
    )
  }
  return (
    <div className="changes" data-testid="changes-room">
      <div className="changes__scopes" role="group" aria-label="Which changes">
        {SCOPES.map(([value, label]) => (
          <button key={value} type="button" className="view-switch__option" aria-pressed={scope === value} onClick={() => setScope(value)} data-testid={`scope-${value}`}>
            {label}
          </button>
        ))}
        <button type="button" className="bubble__copy-button" onClick={refresh} data-testid="changes-refresh">
          Look again
        </button>
      </div>
      {problem && (
        <p className="changes__note" role="alert">
          {problem}
        </p>
      )}
      {changes?.note && <p className="changes__note" data-testid="changes-note">{changes.note}</p>}
      {changes && !changes.note && changes.files.length === 0 && <p className="changes__note" data-testid="changes-none">Nothing changed here.</p>}
      {changes?.files.length > 0 && (
        <ul className="changes__files">
          {changes.files.map((file) => (
            <FileRow key={file.path} file={file} onOpen={onOpenFile} />
          ))}
        </ul>
      )}
      {changes?.omitted > 0 && <p className="changes__note">{changes.omitted} more files aren’t listed.</p>}
      {git && <GitBox projectId={projectId} conversationId={conversationId} git={git} onChanged={refresh} />}
    </div>
  )
}
