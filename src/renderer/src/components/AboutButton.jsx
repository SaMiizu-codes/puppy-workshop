import { useCallback, useEffect, useRef, useState } from 'react'
import { askMain } from '../ask-main.js'
import Brand from './Brand.jsx'

const BADGES = {
  verified: ['Checked with this Workshop', 'about__badge--ok'],
  unverified: ['Not checked with this Workshop yet', 'about__badge--warn'],
  unsupported: ['Not understood by this Workshop', 'about__badge--bad'],
  missing: ['Not installed', 'about__badge--bad'],
}

function Row({ label, children, testId }) {
  return (
    <div className="about__row">
      <dt>{label}</dt>
      <dd data-testid={testId}>{children}</dd>
    </div>
  )
}

/**
 * About the Workshop and Code Puppy: versions, whether this Code Puppy was
 * checked with this Workshop, checking for a newer one, installing it (never
 * by itself; an unchecked version needs an explicit "I understand"), going
 * back to the version before, and Code Puppy's own page.
 */
function AboutDialog({ onClose }) {
  const [about, setAbout] = useState(null)
  const [check, setCheck] = useState(null)
  const [busy, setBusy] = useState('')
  const [said, setSaid] = useState('')
  const [understood, setUnderstood] = useState(false)
  const closeButton = useRef(null)
  const load = useCallback(async () => {
    const answer = await askMain(() => window.workshop.about(), { fallback: '' })
    if (answer.ok) setAbout(answer)
  }, [])

  useEffect(() => {
    void load()
    closeButton.current?.focus()
    const onKeyDown = (event) => event.key === 'Escape' && !busy && onClose()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [load, onClose, busy])

  const run = async (what, call, after) => {
    setBusy(what)
    setSaid('')
    const answer = await askMain(call, { fallback: 'That didn\u2019t work just now.' })
    setBusy('')
    if (!answer.ok) return setSaid(answer.message)
    after(answer)
    await load()
  }
  const checkNow = () => run('check', () => window.workshop.checkUpdates(), (answer) => setCheck(answer.check))
  const installed = (answer) => {
    if (answer.done === false) return setSaid('Nothing was changed.')
    setSaid(answer.succeeded ? `Code Puppy ${answer.version} is installed and running.` : `The install didn\u2019t finish as expected (Code Puppy is ${answer.version ?? 'not installed'}). ${answer.output ? 'Details: ' + answer.output.slice(-300) : ''}`)
    setCheck(null)
  }

  const badge = BADGES[about?.compat?.status] ?? null
  const latest = check?.latest
  return (
    <div className="modal-backdrop">
      <div className="modal workshop-dialog about" role="dialog" aria-modal="true" aria-labelledby="about-title" data-testid="about-dialog">
        <header className="workshop-dialog__header">
          <h2 id="about-title" className="modal__title">
            About and updates
          </h2>
          <button ref={closeButton} type="button" className="dialog-close" aria-label="Close" onClick={onClose} disabled={Boolean(busy)}>
            ×
          </button>
        </header>
        {about && (
          <dl className="about__list">
            <Row label="Workshop" testId="about-workshop">{about.workshop}</Row>
            <Row label="Code Puppy" testId="about-code-puppy">
              {about.codePuppy ?? 'not installed'}
              {about.pax ? ` (engine ${about.pax})` : ''}
              {badge && (
                <span className={`about__badge ${badge[1]}`} data-testid="about-badge" data-status={about.compat.status}>
                  {badge[0]}
                </span>
              )}
            </Row>
            <Row label="Speaks">{`web protocol ${about.protocol} (${about.adapter}); checked with Code Puppy ${about.checkedWith.join(', ')}; needs ${about.minimum} or newer`}</Row>
          </dl>
        )}
        {about?.compat?.reason && <p className="changes__note">{about.compat.reason}</p>}

        <div className="about__actions">
          <button type="button" className="button button--ghost" onClick={checkNow} disabled={Boolean(busy)} data-testid="check-updates">
            {busy === 'check' ? 'Checking\u2026' : 'Check for a newer Code Puppy'}
          </button>
          {about?.canOpenEnginePage && (
            <button type="button" className="button button--ghost" onClick={() => window.workshop.openEnginePage()} data-testid="open-engine-page">
              Open Code Puppy’s own page
            </button>
          )}
        </div>

        {check && (
          <div className="about__update" data-testid="update-result">
            {!check.newer ? (
              <p>You have the newest Code Puppy{latest ? ` (${latest})` : ''}.</p>
            ) : (
              <>
                <p>
                  Code Puppy <strong>{latest}</strong> is available{check.advice?.verified ? ', and it was checked with this Workshop.' : '.'}
                </p>
                {!check.advice?.verified && (
                  <label className="about__understood">
                    <input type="checkbox" checked={understood} onChange={(event) => setUnderstood(event.target.checked)} data-testid="update-understood" />
                    {check.advice?.reason ?? 'It hasn\u2019t been checked with this Workshop.'} I understand.
                  </label>
                )}
                <button
                  type="button"
                  className="button button--send"
                  disabled={Boolean(busy) || (!check.advice?.verified && !understood) || check.advice?.allowed === false}
                  onClick={() => run('install', () => window.workshop.installUpdate(latest, !check.advice?.verified && understood), installed)}
                  data-testid="install-update"
                >
                  {busy === 'install' ? 'Installing\u2026' : `Install ${latest}`}
                </button>
              </>
            )}
          </div>
        )}

        {about?.previous && about.previous !== about.codePuppy && (
          <button type="button" className="button button--ghost" disabled={Boolean(busy)} onClick={() => run('rollback', () => window.workshop.rollbackUpdate(), installed)} data-testid="rollback-update">
            {busy === 'rollback' ? 'Going back\u2026' : `Go back to Code Puppy ${about.previous}`}
          </button>
        )}
        {said && (
          <p className="changes__note" role="status" data-testid="update-said">
            {said}
          </p>
        )}
      </div>
    </div>
  )
}

/** The Workshop badge, which opens About and updates. */
export default function AboutButton({ className = '' }) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <button type="button" className="about__button" onClick={() => setOpen(true)} title="About and updates" data-testid="about-button">
        <Brand className={className} />
      </button>
      {open && <AboutDialog onClose={close} />}
    </>
  )
}
