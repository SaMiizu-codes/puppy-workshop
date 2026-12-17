// A small "are you sure?" box inside the Workshop window: a question, a line
// of detail, and two buttons. The safe answer (`stay`) has the focus, and
// Escape picks it too.
import { useEffect, useRef } from 'react'

export default function AskDialog({ title, detail, go, stay, onGo, onStay, testId }) {
  const safe = useRef(null)
  useEffect(() => {
    safe.current?.focus()
    const pressed = (event) => event.key === 'Escape' && onStay()
    window.addEventListener('keydown', pressed)
    return () => window.removeEventListener('keydown', pressed)
  }, [onStay])
  return (
    <div className="modal-backdrop">
      <div className="modal ask-dialog" role="alertdialog" aria-modal="true" aria-labelledby="ask-title" aria-describedby="ask-detail" data-testid={testId}>
        <h2 id="ask-title" className="modal__title">
          {title}
        </h2>
        <p id="ask-detail" className="ask-dialog__detail">
          {detail}
        </p>
        <div className="modal__actions">
          <button type="button" className="button button--ghost" onClick={onGo}>
            {go}
          </button>
          <button ref={safe} type="button" className="button button--send" onClick={onStay}>
            {stay}
          </button>
        </div>
      </div>
    </div>
  )
}
