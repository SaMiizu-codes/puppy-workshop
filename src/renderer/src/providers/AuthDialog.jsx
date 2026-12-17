import { useEffect, useMemo, useRef, useState } from 'react'
import PuppyFace from '../components/PuppyFace.jsx'
import { useProviders } from './useProviders.js'

const MANY = 10

/** A list Code Puppy asks to choose from; filterable when long. One click answers. */
function Choose({ dialog, onAnswer }) {
  const [filter, setFilter] = useState('')
  const shown = useMemo(() => {
    const needle = filter.trim().toLowerCase()
    return needle ? dialog.options.filter((o) => `${o.label} ${o.description}`.toLowerCase().includes(needle)) : dialog.options
  }, [dialog.options, filter])
  return (
    <>
      {dialog.options.length > MANY && (
        <input className="field__input auth__filter" value={filter} placeholder="Type to narrow the list" aria-label="Narrow the list" onChange={(event) => setFilter(event.target.value)} data-testid="auth-filter" />
      )}
      <ul className="auth__choices" data-testid="auth-choices">
        {shown.map((option) => (
          <li key={option.value}>
            <button type="button" className="choice-row" onClick={() => onAnswer(option.value)} data-value={option.value}>
              <strong>{option.label}</strong>
              {option.description && <span>{option.description}</span>}
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="changes__note">Nothing matches that.</li>}
      </ul>
    </>
  )
}

function TypedAnswer({ dialog, onAnswer }) {
  const [value, setValue] = useState(dialog.initial)
  return (
    <form
      className="auth__text"
      onSubmit={(event) => {
        event.preventDefault()
        if (value.trim()) onAnswer(value.trim())
      }}
    >
      <label className="field">
        <span className="field__label">{dialog.label || 'Your answer'}</span>
        <input className="field__input" value={value} placeholder={dialog.placeholder} maxLength={200} onChange={(event) => setValue(event.target.value)} data-testid="auth-text" autoFocus />
      </label>
      <button type="submit" className="button button--send" disabled={!value.trim()}>
        Continue
      </button>
    </form>
  )
}

function Waiting({ flow, onReopen }) {
  return (
    <div className="auth__wait" data-testid="auth-waiting">
      <p>Finish signing in in your browser. This window closes by itself when you’re done.</p>
      {flow.shown && <pre className="auth__code" data-testid="auth-shown">{flow.shown}</pre>}
      {flow.link ? (
        <div className="auth__links">
          <button type="button" className="button button--ghost" onClick={onReopen} data-testid="auth-open-link">
            Open the link again
          </button>
          <button type="button" className="button button--ghost" onClick={() => window.workshop.copyText(flow.link)} data-testid="auth-copy-link">
            Copy the link
          </button>
        </div>
      ) : (
        <p className="changes__note">Getting the sign-in link from Code Puppy…</p>
      )}
    </div>
  )
}

function Body({ flow, answer, reopenLink }) {
  const dialog = flow.dialog
  if (flow.secretOpen) {
    return (
      <p data-testid="auth-secret-open">
        A small secure window opened. Type or paste it there: it goes straight to Code Puppy and never appears in the Workshop. If you can’t see it, press Cancel and try again.
      </p>
    )
  }
  if (!dialog) return <p data-testid="auth-working">Working on it with Code Puppy…</p>
  const description = dialog.description && <p className="changes__note">{dialog.description}</p>
  switch (dialog.kind) {
    case 'choose':
      return (
        <>
          {description}
          <Choose key={dialog.id} dialog={dialog} onAnswer={(value) => answer(dialog.id, value)} />
        </>
      )
    case 'text':
      return (
        <>
          {description}
          <TypedAnswer key={dialog.id} dialog={dialog} onAnswer={(value) => answer(dialog.id, value)} />
        </>
      )
    case 'confirm':
      return (
        <>
          {description}
          <div className="modal__actions">
            <button type="button" className="button button--ghost" onClick={() => answer(dialog.id, null)}>
              {dialog.no || 'No'}
            </button>
            <button type="button" className="button button--send" onClick={() => answer(dialog.id, dialog.yes || 'yes')} data-testid="auth-yes">
              {dialog.yes || 'Yes'}
            </button>
          </div>
        </>
      )
    case 'wait':
      return (
        <>
          {description}
          <Waiting flow={flow} onReopen={reopenLink} />
        </>
      )
    default:
      return (
        <>
          <pre className="auth__code">{dialog.text}</pre>
          <button type="button" className="button button--send" onClick={() => answer(dialog.id, 'ok')}>
            OK
          </button>
        </>
      )
  }
}

/**
 * Code Puppy's own sign-in (or model, or account) dialogs, drawn in the Workshop's look. The words are Code
 * Puppy's; the Workshop only lays them out. Anything secret is typed in the secure window instead.
 */
export default function AuthDialog() {
  const { flow, answer, cancel, dismiss, reopenLink } = useProviders()
  const box = useRef(null)
  const open = flow.active || flow.finished
  useEffect(() => {
    if (open) box.current?.querySelector('input, button')?.focus()
  }, [open, flow.dialog?.id, flow.finished])
  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event) => event.key === 'Escape' && (flow.active ? cancel() : dismiss())
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, flow.active, cancel, dismiss])
  if (!open) return null
  return (
    <div className="modal-backdrop modal-backdrop--top">
      <div ref={box} className="modal workshop-dialog auth" role="dialog" aria-modal="true" aria-labelledby="auth-title" data-testid="auth-dialog" data-kind={flow.kind}>
        <header className="workshop-dialog__header">
          <PuppyFace mood={flow.finished && !flow.ok ? 'worried' : 'happy'} size={52} />
          <h2 id="auth-title" className="modal__title">
            {flow.dialog?.title && flow.active ? flow.dialog.title : flow.heading}
          </h2>
        </header>
        {flow.active && <Body flow={flow} answer={answer} reopenLink={reopenLink} />}
        {flow.finished && (
          <div data-testid="auth-outcome" data-ok={flow.ok === true}>
            {flow.ok ? (
              <>
                <p className="auth__ok">All set.</p>
                {(flow.messages ?? []).map((line) => (
                  <p key={line} className="changes__note">
                    {line}
                  </p>
                ))}
              </>
            ) : (
              <p className="changes__note" role="alert">
                {flow.error}
              </p>
            )}
          </div>
        )}
        <div className="modal__actions">
          {flow.active ? (
            <button type="button" className="button button--ghost" onClick={cancel} data-testid="auth-cancel">
              Cancel
            </button>
          ) : (
            <button type="button" className="button button--send" onClick={dismiss} data-testid="auth-done">
              {flow.ok ? 'Done' : 'Close'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
