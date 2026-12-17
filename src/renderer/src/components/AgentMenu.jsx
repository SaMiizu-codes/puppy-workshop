import { useEffect, useRef, useState } from 'react'

export const AGENT_GLOBAL_NOTE = 'Code Puppy\u2019s agent applies to every chat, here and in PowerShell (like /agent in the terminal).'

/**
 * The "+" by the message box: Code Puppy's agent, like `/agent NAME`.
 * `choices` is Code Puppy's own list ({ agents: [{ name, display, description }], current }).
 * It is ONE setting for every chat (Code Puppy's own behaviour), and the menu
 * says so. Hidden when Code Puppy offers no choice.
 */
export default function AgentMenu({ choices, chosen, onChoose, disabled = false }) {
  const [open, setOpen] = useState(false)
  const menu = useRef(null)

  useEffect(() => {
    if (!open) return
    const close = (event) => {
      if (event.type === 'keydown' ? event.key === 'Escape' : !menu.current?.contains(event.target)) setOpen(false)
    }
    window.addEventListener('keydown', close)
    window.addEventListener('mousedown', close)
    return () => {
      window.removeEventListener('keydown', close)
      window.removeEventListener('mousedown', close)
    }
  }, [open])

  if (!choices?.agents?.length) return null
  const current = choices.agents.find((agent) => agent.name === chosen)
  const label = current?.display ?? chosen ?? 'Code Puppy\u2019s agent'
  const pick = (name) => {
    setOpen(false)
    if (name !== chosen) onChoose(name)
  }

  return (
    <div className="agent-menu" ref={menu}>
      <button
        type="button"
        className="button button--ghost composer__attach agent-menu__toggle"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Agent: ${label}`}
        title={`Agent: ${label}. ${AGENT_GLOBAL_NOTE}`}
        onClick={() => setOpen((shown) => !shown)}
        disabled={disabled}
        data-testid="agent-menu"
      >
        +
      </button>
      {open && (
        <div className="agent-menu__list" role="menu" aria-label="Code Puppy's agent" data-testid="agent-list">
          <p className="agent-menu__note" data-testid="agent-global-note">
            {AGENT_GLOBAL_NOTE}
          </p>
          <ul>
            {choices.agents.map((agent) => (
              <li key={agent.name} role="none">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={chosen === agent.name}
                  className="agent-menu__option"
                  onClick={() => pick(agent.name)}
                  data-testid={`agent-option-${agent.name}`}
                >
                  <span className="agent-menu__name">{agent.display}</span>
                  {agent.description && <span className="agent-menu__description">{agent.description}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
