import { useState } from 'react'
import { friendlyError } from '../../../shared/friendly-errors.js'

const ACTION_LABELS = {
  'switch-model': 'Choose another model',
  'sign-in': 'How to sign in',
  retry: 'Try again',
  compact: 'Compact this chat',
  'new-chat': 'Start a new chat',
  restart: 'Restart Code Puppy',
}
const SIGN_IN_HELP = 'Open PowerShell and run: code-puppy, then type /login (or /keys for an API key). The Workshop picks it up on the next message.'

const resetText = (iso) => {
  const when = new Date(iso)
  return Number.isNaN(when.getTime()) ? '' : `The service says it resets ${when.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.`
}

/**
 * A reply that didn't finish, in plain words: what happened, what can be
 * done, and the technical text on request (copyable). `onAction(kind)` does
 * the chosen step; nothing happens by itself (a model is never switched
 * without the user picking one).
 */
export default function FriendlyError({ technical, fallback, model = '', onAction }) {
  const [details, setDetails] = useState(false)
  const [copied, setCopied] = useState(false)
  const [help, setHelp] = useState('')
  const explained = friendlyError(technical || fallback || '')
  const act = (kind) => {
    if (kind === 'sign-in') return setHelp(SIGN_IN_HELP)
    onAction?.(kind)
  }
  const copy = async () => {
    await window.workshop.copyText(explained.technical)
    setCopied(true)
  }
  return (
    <div className="bubble__note bubble__note--error friendly-error" data-testid="reply-error" data-kind={explained.kind}>
      <p className="friendly-error__title">{explained.title}</p>
      <p className="friendly-error__message">{explained.message}</p>
      {model && (
        <p className="friendly-error__reset" data-testid="error-model">
          This reply was using {model}. Nothing is switched unless you choose it.
        </p>
      )}
      {explained.resetAt && <p className="friendly-error__reset">{resetText(explained.resetAt)}</p>}
      {help && <p className="friendly-error__reset" role="note">{help}</p>}
      <div className="friendly-error__actions">
        {explained.actions
          .filter((kind) => kind !== 'details' && (onAction || kind === 'sign-in'))
          .map((kind) => (
            <button key={kind} type="button" className="button button--ghost" onClick={() => act(kind)} data-testid={`error-action-${kind}`}>
              {ACTION_LABELS[kind]}
            </button>
          ))}
        {explained.technical && (
          <button type="button" className="button button--ghost" onClick={() => setDetails((shown) => !shown)} aria-expanded={details} data-testid="error-details-toggle">
            {details ? 'Hide details' : 'Show details'}
          </button>
        )}
        {explained.technical && (
          <button type="button" className="button button--ghost" onClick={copy} data-testid="error-copy">
            {copied ? 'Copied' : 'Copy details'}
          </button>
        )}
      </div>
      {details && <pre className="friendly-error__details" data-testid="error-details">{explained.technical}</pre>}
    </div>
  )
}
