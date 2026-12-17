import { useCallback, useEffect, useRef, useState } from 'react'
import ModelChoice from '../providers/ModelChoice.jsx'
import ProjectsFolderChoice from '../providers/ProjectsFolderChoice.jsx'
import ProvidersPanel from '../providers/ProvidersPanel.jsx'
import { hasConnection, useProviders } from '../providers/useProviders.js'
import { useProfile, useProfileActions } from '../profile.js'
import { LookFields, NameFields } from './ProfileFields.jsx'
import PuppyFace from './PuppyFace.jsx'

export function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        fill="currentColor"
        d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.6 7.6 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"
        transform="translate(-1 0)"
      />
    </svg>
  )
}

/** Names and look, saved to the Workshop (and the names to Code Puppy too, as the welcome does). */
function NamesAndLook() {
  const profile = useProfile()
  const { save } = useProfileActions()
  const [names, setNames] = useState({ puppyName: profile.puppyName, ownerName: profile.ownerName, workshopName: profile.workshopName })
  const [accent, setAccent] = useState(profile.accent)
  const [said, setSaid] = useState('')
  const store = async () => {
    const answer = await save({ ...names, accent }, true)
    setSaid(answer.ok ? 'Saved.' : answer.message)
  }
  return (
    <div data-testid="settings-names">
      <NameFields names={names} setNames={setNames} />
      <LookFields accent={accent} setAccent={setAccent} />
      <div className="modal__actions">
        {said && <span role="status" className="changes__note">{said}</span>}
        <button type="button" className="button button--send" onClick={store} disabled={!names.puppyName.trim()} data-testid="settings-names-save">
          Save names and look
        </button>
      </div>
    </div>
  )
}

function Section({ id, title, open, children }) {
  return (
    <details className="settings-section" open={open} data-testid={`settings-${id}`}>
      <summary>{title}</summary>
      <div className="settings-section__body">{children}</div>
    </details>
  )
}

/**
 * The settings gear's window. Everything the Workshop adds is here and nothing is forced on anyone: a project's own
 * switches come first (`children`, when opened from a project), then AI providers, the default model, where new
 * projects go, and names and look. Providers start open until something is connected.
 */
export function SettingsDialog({ testId, title, subtitle, onClose, children }) {
  const closeButton = useRef(null)
  const { overview } = useProviders()
  const [startWithProviders] = useState(() => !hasConnection(overview)) // open at first only when nothing is connected; never snaps shut when she connects
  useEffect(() => {
    closeButton.current?.focus()
    const onKeyDown = (event) => event.key === 'Escape' && !document.querySelector('[data-testid="auth-dialog"]') && onClose()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])
  return (
    <div className="modal-backdrop">
      <div className="modal workshop-dialog project-settings settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title" data-testid={testId}>
        <header className="workshop-dialog__header">
          <PuppyFace mood="happy" size={52} />
          <div>
            <h2 id="settings-title" className="modal__title">
              {title}
            </h2>
            {subtitle}
          </div>
          <button ref={closeButton} type="button" className="dialog-close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        {children}
        <Section id="providers" title="AI providers: connect or manage" open={startWithProviders}>
          <ProvidersPanel heading={false} />
        </Section>
        <Section id="model" title="Default model">
          <ModelChoice />
        </Section>
        <Section id="projects-folder" title="Where new projects go">
          <ProjectsFolderChoice />
        </Section>
        <Section id="look" title="Names and look">
          <NamesAndLook />
        </Section>
        <div className="modal__actions">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

/** A gear button and the window it opens. `label`/`testId` differ per place; `children` is shown first inside the window. */
export function SettingsGear({ label, title, subtitle, testId, gearTestId, children }) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <button type="button" className="gear-button" onClick={() => setOpen(true)} aria-label={label} title={title} data-testid={gearTestId}>
        <GearIcon />
      </button>
      {open && (
        <SettingsDialog testId={testId} title={title} subtitle={subtitle} onClose={close}>
          {children}
        </SettingsDialog>
      )}
    </>
  )
}
