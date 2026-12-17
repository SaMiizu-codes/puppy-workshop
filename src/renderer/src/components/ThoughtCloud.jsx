import { useEffect, useRef, useState } from 'react'
import { useNames } from '../profile.js'

const STATUS_WORDS = { pending: 'waiting', in_progress: 'working', completed: 'done', failed: 'failed' }
const ANSWER_WORDS = { allowed: 'You allowed it', declined: 'You said no', cancelled: 'Closed without an answer' }

const timeOf = (at) => (at ? new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '')
// kind -> [one, many], in the order they're listed in the summary
const COUNTED = [
  ['thought', 'thinking note', 'thinking notes'],
  ['reasoning', 'reasoning summary', 'reasoning summaries'],
  ['tool', 'tool', 'tools'],
  ['permission', 'permission question', 'permission questions'],
  ['autoAllowed', 'step allowed by Trusted coding', 'steps allowed by Trusted coding'],
  ['error', 'problem', 'problems'],
]

const kindOf = (entry) => (entry.kind === 'trusted' ? (entry.allowed ? 'autoAllowed' : 'trustedAsked') : entry.kind)

/** "2 thinking notes, 1 tool": only real things, counted. */
function summarise(activity) {
  return COUNTED.map(([kind, one, many]) => {
    const n = activity.filter((entry) => kindOf(entry) === kind).length
    return n === 0 ? null : `${n} ${n === 1 ? one : many}`
  })
    .filter(Boolean)
    .join(', ')
}

function Entry({ entry }) {
  const label = {
    thought: 'Thinking note',
    reasoning: 'Reasoning summary',
    tool: 'Tool',
    permission: 'Asked permission',
    trusted: entry.allowed ? 'Allowed by Trusted coding' : 'Trusted coding asked you',
    error: 'Problem',
    stopped: 'Stopped',
  }[entry.kind]
  return (
    <li className={`thought thought--${entry.kind}`} data-testid="thought-entry" data-kind={entry.kind}>
      <div className="thought__meta">
        <span className="thought__label">{label ?? entry.kind}</span>
        {entry.at && <time className="thought__time">{timeOf(entry.at)}</time>}
        {entry.orderUnsure && <span className="thought__hint">exact position unknown</span>}
      </div>
      <EntryBody entry={entry} />
    </li>
  )
}

function EntryBody({ entry }) {
  switch (entry.kind) {
    case 'thought':
      return entry.text === null ? (
        <p className="thought__missing">Code Puppy didn’t save this thinking note, so it can’t be shown again.</p>
      ) : (
        <p className="thought__text">{entry.text}</p>
      )
    case 'reasoning':
      return entry.text === null ? (
        <p className="thought__missing">A reasoning summary was shared here, but its words weren’t saved.</p>
      ) : (
        <>
          <p className="thought__text">{entry.text}</p>
          {entry.nextSteps && <p className="thought__steps">Next steps:{'\n'}{entry.nextSteps}</p>}
        </>
      )
    case 'tool':
      return (
        <>
          <p className="thought__line">
            {entry.title}
            <span className={`thought__status thought__status--${entry.status ?? 'unknown'}`}>
              {STATUS_WORDS[entry.status] ?? 'status unknown'}
            </span>
          </p>
          {entry.command && <code className="thought__code">{entry.command}</code>}
          {(entry.paths ?? []).map((path) => (
            <code key={path} className="thought__code">{path}</code>
          ))}
          {entry.problem && <p className="thought__problem">{entry.problem}</p>}
          {entry.output && (
            <details className="thought__output" data-testid="thought-output">
              <summary>{entry.toolKind === 'execute' ? 'See the output' : 'See the change'}</summary>
              <pre>{entry.output}</pre>
            </details>
          )}
          {entry.detailsMissing && <p className="thought__missing">The details of this step weren’t saved.</p>}
        </>
      )
    case 'permission':
      return (
        <>
          <p className="thought__line">{entry.title}</p>
          {entry.detail && <code className="thought__code">{entry.detail}</code>}
          <p className="thought__answer">
            {entry.answer ? ANSWER_WORDS[entry.answer] ?? entry.answer : 'Waiting for your answer…'}
            {entry.answerLabel && ` (“${entry.answerLabel}”)`}
          </p>
        </>
      )
    case 'trusted':
      return (
        <>
          <p className="thought__line">{entry.title}</p>
          <p className="thought__answer">{entry.allowed ? `Rule: ${entry.text}` : `Because ${entry.text}`}</p>
        </>
      )
    case 'error':
      return <pre className="thought__problem thought__problem--block">{entry.text}</pre>
    case 'stopped':
      return <p className="thought__line">You pressed Stop.</p>
    default:
      return null
  }
}

function Nothing({ working }) {
  const { puppy, puppys } = useNames()
  return (
    <p className="thoughts__nothing" data-testid="thoughts-nothing">
      {working
        ? `Nothing to show yet. ${puppys} thinking notes and steps will pop up here as they arrive.`
        : `${puppy} didn’t share any thinking notes for this reply. What is available depends on the model and provider.`}
    </p>
  )
}

/**
 * The puppy's Thoughts: a little thought cloud above one of his replies, showing
 * ONLY what Code Puppy actually reported (thinking notes, steps, permission
 * questions, problems), oldest first. Collapsed until opened; can be opened
 * or closed at any time, even while the puppy is working. How clouds start (folded
 * or open), or whether they show at all, is the user's preference (`shown`).
 */
export default function ThoughtCloud({ message, onCopyLog, shown = 'folded' }) {
  const { puppy, puppys } = useNames()
  const thoughtsTitle = `${puppys} Thoughts`
  const [open, setOpen] = useState(shown === 'open')
  useEffect(() => setOpen(shown === 'open'), [shown])
  const list = useRef(null)
  const working = message.phase === 'streaming'
  const activity = message.activity ?? []
  const bodyId = `thoughts-${message.id}`
  const summary = summarise(activity)

  useEffect(() => {
    // Follow new entries while the puppy works, like a terminal would.
    if (open && working && list.current) list.current.scrollTop = list.current.scrollHeight
  }, [open, working, activity])

  if (shown === 'hidden') return null
  return (
    <section
      className={`thoughts${open ? ' thoughts--open' : ''}${working ? ' thoughts--working' : ''}`}
      data-testid="thought-cloud"
      aria-label={thoughtsTitle}
    >
      <button
        type="button"
        className="thoughts__toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      >
        <span className="thoughts__title">{thoughtsTitle}</span>
        {working ? (
          <span className="thoughts__working" data-testid="thoughts-working">
            <span className="thinking-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {puppy} is working{summary ? ` · ${summary}` : ''}
          </span>
        ) : (
          <span className="thoughts__summary">{summary || 'No thinking notes shared'}</span>
        )}
        <span className="thoughts__chevron" aria-hidden="true" />
      </button>

      {open && (
        <div className="thoughts__body" id={bodyId}>
          {activity.length === 0 ? (
            <Nothing working={working} />
          ) : (
            <ol className="thoughts__list" ref={list}>
              {activity.map((entry) => (
                <Entry key={entry.id} entry={entry} />
              ))}
            </ol>
          )}
          <div className="thoughts__footer">
            <button type="button" className="thoughts__copy" onClick={() => onCopyLog(message)}>
              Copy diagnostic log…
            </button>
          </div>
        </div>
      )}
      <span className="thoughts__puff thoughts__puff--big" aria-hidden="true" />
      <span className="thoughts__puff thoughts__puff--small" aria-hidden="true" />
    </section>
  )
}
