// Asks for a project-relative path: a new file or folder's name, or where to
// rename or move something ("src/old.js" to "src/parts/new.js"). The main
// process checks the path; its reason shows here if it says no.
// `submit(path)` resolves when done, or throws with friendly words.
import { useEffect, useRef, useState } from 'react'
import { nameOf } from '../../editor-view.js'

export default function NameDialog({ title, hint, value, action, submit, onClose }) {
  const [path, setPath] = useState(value)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)
  const field = useRef(null)

  useEffect(() => {
    // Ready to type the name: the folder part stays, the name (without its ending) is selected.
    const input = field.current
    const name = nameOf(value)
    const start = value.length - name.length
    const dot = name.lastIndexOf('.')
    input.focus()
    input.setSelectionRange(start, dot > 0 ? start + dot : value.length)
  }, [value])

  const done = async (event) => {
    event.preventDefault()
    setBusy(true)
    setProblem(null)
    try {
      await submit(path.trim().replace(/\\/g, '/'))
      onClose()
    } catch (error) {
      setProblem(error.message)
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop">
      <form className="modal name-dialog" role="dialog" aria-modal="true" aria-labelledby="name-title" onSubmit={done} data-testid="name-dialog">
        <h2 id="name-title" className="modal__title">
          {title}
        </h2>
        <label className="field">
          <span className="field__hint">{hint}</span>
          <input
            ref={field}
            className="field__input name-dialog__input"
            value={path}
            onChange={(event) => setPath(event.target.value)}
            onKeyDown={(event) => event.key === 'Escape' && !busy && onClose()}
            spellCheck={false}
            data-testid="name-input"
          />
        </label>
        {problem && (
          <p className="dialog-error" role="alert">
            {problem}
          </p>
        )}
        <div className="modal__actions">
          <button type="button" className="button button--ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="button button--send" disabled={busy || !path.trim()}>
            {action}
          </button>
        </div>
      </form>
    </div>
  )
}
