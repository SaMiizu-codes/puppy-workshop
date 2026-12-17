import { useEffect, useRef, useState } from 'react'
import { ALLOWANCE_NOTE, contextText, COST_NOTE, costText, tokensText } from '../usage-text.js'

const NOT_REPORTED = 'not reported'

function Row({ label, children, testId }) {
  return (
    <div className="about__row">
      <dt>{label}</dt>
      <dd data-testid={testId}>{children}</dd>
    </div>
  )
}

const sessionName = (session) => session.title || `Chat ${session.id.slice(0, 8)}`

/** What a delegated task runs on, said honestly: its own model if Code Puppy named one. */
const taskModel = (task) => task.model || 'model not reported yet'

function ThisChat({ session, chosen }) {
  const model = session?.model || chosen
  const tokens = tokensText(session?.tokens)
  const running = tokensText(session?.running)
  const cost = session ? costText(session.cost, session.costIsLowerBound) : ''
  return (
    <dl className="about__list" data-testid="usage-this-chat">
      <Row label="Model in use" testId="usage-model">
        {model ? <strong>{model}</strong> : NOT_REPORTED}
        {session?.activity && session.activity !== 'ready' ? ` (${session.activity})` : ''}
      </Row>
      <Row label="Context" testId="usage-context">
        {contextText(session) || NOT_REPORTED}
      </Row>
      <Row label="Tokens, reported by the provider" testId="usage-tokens">
        {tokens ? `${tokens} since this chat was opened here` : 'none yet in this window'}
        {running ? ` · this reply so far: ${running}` : ''}
      </Row>
      <Row label="Cost" testId="usage-cost">
        {cost || 'not priced: Code Puppy has no price for this model'}
        <span className="usage-panel__note">{COST_NOTE}</span>
      </Row>
    </dl>
  )
}

function ChatsRunning({ sessions, current }) {
  if (!sessions.length) return <p className="changes__note">No chats are open in Code Puppy yet.</p>
  return (
    <ul className="usage-panel__list" data-testid="usage-sessions">
      {sessions.map((session) => (
        <li key={session.id} data-busy={session.busy} data-current={session.id === current}>
          <strong>{sessionName(session)}</strong>
          <span>{session.model || 'model not reported yet'}</span>
          <span className={`usage-panel__state${session.busy ? ' usage-panel__state--busy' : ''}`}>{session.busy ? `working${session.activity && session.activity !== 'ready' ? `: ${session.activity}` : ''}` : 'idle'}</span>
        </li>
      ))}
    </ul>
  )
}

function Tasks({ tasks }) {
  if (!tasks.length) return <p className="changes__note">No delegated or background tasks.</p>
  return (
    <ul className="usage-panel__list" data-testid="usage-tasks">
      {tasks.map((task) => (
        <li key={`${task.sessionId}:${task.id}`} data-status={task.status}>
          <strong>
            {task.agent || 'agent'}
            {task.background ? ' (background)' : ''}
          </strong>
          <span>{taskModel(task)}</span>
          <span className={`usage-panel__state${task.status === 'running' ? ' usage-panel__state--busy' : ''}`}>
            {task.status === 'running' ? task.activity || 'working' : `finished${task.outcome ? `: ${String(task.outcome)}` : ''}`}
          </span>
          {tokensText(task.usage) && <span className="usage-panel__tokens">{tokensText(task.usage)}</span>}
        </li>
      ))}
    </ul>
  )
}

/**
 * What Code Puppy reports about the chat being looked at, every chat it has
 * open, and the tasks they handed to other agents: the model in use, tokens,
 * and costs. Each figure says where it comes from; what Code Puppy doesn't
 * send (allowance, reset times) is said to be missing, never filled in.
 */
export default function UsagePanel({ workload, sessionId, chosenModel, onClose }) {
  const closeButton = useRef(null)
  useEffect(() => {
    closeButton.current?.focus()
    const onKeyDown = (event) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])
  const session = workload.sessions.find((entry) => entry.id === sessionId) ?? null
  const busyCount = workload.sessions.filter((entry) => entry.busy).length
  const runningTasks = workload.tasks.filter((task) => task.status === 'running').length
  return (
    <div className="modal-backdrop">
      <div className="modal workshop-dialog about usage-panel" role="dialog" aria-modal="true" aria-labelledby="usage-title" data-testid="usage-panel">
        <header className="workshop-dialog__header">
          <h2 id="usage-title" className="modal__title">
            Models, usage and activity
          </h2>
          <button ref={closeButton} type="button" className="dialog-close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <h3 className="usage-panel__heading">This chat</h3>
        <ThisChat session={session} chosen={chosenModel} />
        <h3 className="usage-panel__heading">
          Chats open in Code Puppy ({workload.sessions.length}, {busyCount} working)
        </h3>
        <ChatsRunning sessions={workload.sessions} current={sessionId} />
        <h3 className="usage-panel__heading">Delegated and background tasks ({runningTasks} running)</h3>
        <Tasks tasks={workload.tasks} />
        <h3 className="usage-panel__heading">Allowance and resets</h3>
        <p className="changes__note" data-testid="usage-allowance">
          {ALLOWANCE_NOTE}
        </p>
        <p className="changes__note">Chats running in PowerShell can’t be seen from here, so they aren’t counted above.</p>
      </div>
    </div>
  )
}

/** The button that opens the panel. */
export function UsageButton({ workload, sessionId, chosenModel }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="button button--ghost usage-button" onClick={() => setOpen(true)} data-testid="usage-button" title="Models, tokens, estimated cost, and what is running">
        Usage
      </button>
      {open && <UsagePanel workload={workload} sessionId={sessionId} chosenModel={chosenModel} onClose={() => setOpen(false)} />}
    </>
  )
}
