import { useEffect, useMemo, useRef, useState } from 'react'
import { buildDiagnosticLog } from '../diagnostic-log.js'
import { useNames } from '../profile.js'
import PuppyFace from './PuppyFace.jsx'

/**
 * Preview of a diagnostic log before it goes anywhere. What's in the box is
 * EXACTLY what gets copied. Thinking notes are left out unless the box is ticked
 * the box (it starts unticked every time).
 */
export default function DiagnosticLogDialog({ context, onClose }) {
  const names = useNames()
  const [includeThinking, setIncludeThinking] = useState(false)
  const [copied, setCopied] = useState('')
  const closeButton = useRef(null)
  const madeAt = useMemo(() => new Date(), [])
  const log = useMemo(() => buildDiagnosticLog({ ...context, includeThinking, now: madeAt, names }), [context, includeThinking, madeAt, names.puppy, names.owner, names.workshop])

  useEffect(() => {
    closeButton.current?.focus()
    const onKeyDown = (event) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  useEffect(() => setCopied(''), [log])

  const copy = async () => {
    const ok = await window.workshop.copyText(log).catch(() => false)
    setCopied(ok ? 'Copied! You can paste it wherever you need it now.' : 'Hmm, that didn’t copy. Please try again.')
  }

  return (
    <div className="modal-backdrop">
      <div
        className="modal workshop-dialog log-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="log-title"
        data-testid="log-dialog"
      >
        <header className="workshop-dialog__header">
          <PuppyFace mood="happy" size={52} />
          <div>
            <h2 id="log-title" className="modal__title">
              Diagnostic log
            </h2>
            <p className="workshop-dialog__subtitle">Check it over before you share it. This is exactly what will be copied.</p>
          </div>
          <button ref={closeButton} type="button" className="dialog-close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>

        <p className="log-dialog__privacy" data-testid="log-privacy">
          <strong>Heads up:</strong> logs can include private things, like folder and file names (with your Windows user
          name), commands {names.puppy} ran, and error messages. Nothing is sent anywhere; it only goes to your clipboard when you
          press Copy.
        </p>

        <label className="log-dialog__toggle">
          <input
            type="checkbox"
            checked={includeThinking}
            onChange={(event) => setIncludeThinking(event.target.checked)}
            data-testid="log-include-thinking"
          />
          Include {names.puppys} thinking notes
          <span className="log-dialog__toggle-hint">They can quote your messages and project details.</span>
        </label>

        <textarea className="log-dialog__preview" readOnly value={log} aria-label="Log preview" data-testid="log-preview" />

        <div className="modal__actions log-dialog__actions">
          <span className="log-dialog__copied" role="status">
            {copied}
          </span>
          <button type="button" className="button button--ghost" onClick={onClose}>
            Close
          </button>
          <button type="button" className="button button--send" onClick={copy}>
            Copy log
          </button>
        </div>
      </div>
    </div>
  )
}
