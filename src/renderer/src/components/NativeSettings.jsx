import { useEffect, useState } from 'react'
import { askMain } from '../ask-main.js'
import { permissionText } from '../project-settings-view.js'
import { useNames } from '../profile.js'

const MODES = [
  ['read-only', 'Ask first'],
  ['auto', 'Auto'],
  ['full', 'Full'],
]

/**
 * Code Puppy's own switches, inside the settings gear: its permission mode (a
 * global setting, like /permissions: also for new chats and PowerShell) and
 * this chat's plan mode (kept per chat, like /plan). Both are read from and
 * changed in Code Puppy itself; the Workshop adds no rules of its own.
 */
export default function NativeSettings({ projectId, conversationId, permissionMode, disabled }) {
  const { puppy } = useNames()
  const [plan, setPlan] = useState(null) // true / false / null (not known yet)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const permissions = permissionText(permissionMode)

  useEffect(() => {
    setPlan(null)
    if (!conversationId || disabled) return
    let current = true
    askMain(() => window.workshop.planMode(projectId, conversationId, null), { fallback: '' }).then((answer) => current && answer.ok && setPlan(answer.on))
    return () => {
      current = false
    }
  }, [projectId, conversationId, disabled])

  const change = async (call, after) => {
    setBusy(true)
    const answer = await askMain(call, { fallback: 'Code Puppy couldn\u2019t change that just now.' })
    setBusy(false)
    setProblem(answer.ok ? '' : answer.message)
    if (answer.ok) after?.(answer)
  }

  return (
    <>
      <section className="project-settings__section">
        <h3 className="project-settings__heading">When {puppy} asks first</h3>
        <label className="native-setting">
          <span className="native-setting__label">Permissions</span>
          <select
            className="chat-settings__select"
            value={permissionMode ?? ''}
            disabled={disabled || busy}
            onChange={(event) => change(() => window.workshop.setPermissions(conversationId, event.target.value))}
            data-testid="permission-chip"
          >
            {!permissionMode && <option value="">Not known yet</option>}
            {MODES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <p data-testid="permission-mode" data-known={permissions.known}>
          {permissions.text}
        </p>
        <p className="project-settings__hint" data-testid="permission-source">
          This is Code Puppy&apos;s own setting, the same here and in PowerShell (<code>/permissions</code>). Changing it here changes it there too.
        </p>
      </section>

      {conversationId && (
        <section className="project-settings__section">
          <h3 className="project-settings__heading">Plan mode (this chat)</h3>
          <button
            type="button"
            className={`button button--ghost native-setting__toggle${plan ? ' native-setting__toggle--on' : ''}`}
            aria-pressed={plan === true}
            disabled={disabled || busy || plan === null}
            onClick={() => change(() => window.workshop.planMode(projectId, conversationId, !plan), (answer) => setPlan(answer.on))}
            data-testid="plan-chip"
          >
            Plan mode {plan === null ? '\u2026' : plan ? 'on' : 'off'}
          </button>
          <p className="project-settings__hint">{puppy} plans with read-only tools until you approve the plan (Code Puppy&apos;s <code>/plan</code>).</p>
        </section>
      )}
      {problem && (
        <p className="project-settings__problem" role="alert">
          {problem}
        </p>
      )}
    </>
  )
}
