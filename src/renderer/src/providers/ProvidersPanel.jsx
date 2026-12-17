import { useState } from 'react'
import { ACCOUNT_NAME, API_KEY_PROVIDERS, CONNECT, PROVIDER_CARDS } from '../../../shared/providers.js'
import { useProviders } from './useProviders.js'

/** The words people know a provider by. */
export function providerName(id) {
  return PROVIDER_CARDS.find((card) => card.provider === id)?.label ?? API_KEY_PROVIDERS.find((p) => p.id === id)?.label ?? id
}

function Connected({ overview, connect }) {
  const { accounts, claude, keys } = overview.connections
  const signedIn = accounts.filter((account) => account.signedIn)
  if (!signedIn.length && claude !== 'signed-in') return <p className="changes__note" data-testid="providers-none">Nothing is connected yet. You can look around first and connect later: it is always here in settings.</p>
  return (
    <ul className="providers__connected" data-testid="providers-connected">
      {signedIn.map((account) => (
        <li key={account.login} data-provider={account.provider}>
          <span className="providers__tick" aria-hidden="true">✓</span>
          <strong>{providerName(account.provider)}</strong>
          {account.profile && <span className="providers__sub">{account.profile}</span>}
          <span className="providers__sub">signed in</span>
          <button type="button" className="button button--ghost button--small" onClick={() => connect('manage-account', { account: account.login })} data-testid={`manage-${account.login}`}>
            Manage
          </button>
        </li>
      ))}
      {claude === 'signed-in' && (
        <li data-provider="claude-code">
          <span className="providers__tick" aria-hidden="true">✓</span>
          <strong>Claude</strong>
          <span className="providers__sub">signed in (to sign out, type /claude_code logout in a chat)</span>
        </li>
      )}
      {keys.length > 0 && <li className="providers__keys">Saved API key names: {keys.join(', ')} (the keys themselves stay with Code Puppy)</li>}
    </ul>
  )
}

/** The Claude / OpenRouter / vLLM card: Code Puppy signs these in from a terminal, so the Workshop opens it and watches. */
function Guided({ card, guided, start, cancel }) {
  const mine = guided.kind === card.id
  const waiting = mine && guided.active
  return (
    <div className="providers__guide" data-testid={`guide-${card.id}`} data-state={mine ? guided.state : 'idle'}>
      <p>
        <strong>Terminal window, but nothing to look up.</strong> Code Puppy signs {card.label} in from its own terminal for now. The Workshop opens it, puts the one command on your clipboard, and notices
        when you’re connected.
      </p>
      {!waiting && (
        <button type="button" className="button button--send" onClick={() => start(card.id)} data-testid={`guide-open-${card.id}`}>
          Open Code Puppy’s window
        </button>
      )}
      {waiting && (
        <ol className="providers__steps" data-testid="guide-steps">
          <li>
            A Code Puppy window opened. Click inside it, press <kbd>Ctrl</kbd>+<kbd>V</kbd> and then <kbd>Enter</kbd>: that pastes <code>{guided.command}</code>.
          </li>
          <li>Finish signing in in your browser. When it works, Code Puppy’s window says so and this card updates by itself.</li>
          <li>
            You can close Code Puppy’s window afterwards (type <code>/exit</code>).
            <button type="button" className="button button--ghost button--small" onClick={() => window.workshop.copyText(guided.command)}>
              Copy the command again
            </button>
          </li>
        </ol>
      )}
      {waiting && (
        <button type="button" className="button button--ghost" onClick={cancel} data-testid="guide-cancel">
          Stop waiting
        </button>
      )}
      {mine && guided.state === 'done' && <p className="auth__ok" role="status" data-testid="guide-done">Connected. {card.label} is ready.</p>}
      {mine && guided.state === 'timeout' && <p className="changes__note" role="alert">Nothing connected yet. Run the steps again whenever you like.</p>}
      {mine && guided.state === 'failed' && <p className="changes__note" role="alert">{guided.error}</p>}
    </div>
  )
}

function ApiKeyForm({ onStart, onBack, busy }) {
  const [provider, setProvider] = useState('')
  const [name, setName] = useState('main')
  const [all, setAll] = useState(false)
  const nameOk = ACCOUNT_NAME.test(name)
  const list = API_KEY_PROVIDERS.filter((p) => all || p.popular)
  return (
    <form
      className="providers__keyform"
      data-testid="api-key-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (provider && nameOk) onStart(provider, name)
      }}
    >
      <p className="field__label">Which company is the key from?</p>
      <div className="providers__chips" role="radiogroup" aria-label="Provider">
        {list.map((p) => (
          <label key={p.id} className={`providers__chip${provider === p.id ? ' providers__chip--on' : ''}`}>
            <input type="radio" name="provider" checked={provider === p.id} onChange={() => setProvider(p.id)} data-testid={`key-provider-${p.id}`} />
            {p.label}
          </label>
        ))}
        {!all && (
          <button type="button" className="button button--ghost button--small" onClick={() => setAll(true)}>
            More providers…
          </button>
        )}
      </div>
      <label className="field">
        <span className="field__label">Name this connection (just for you)</span>
        <input className="field__input" value={name} maxLength={32} onChange={(event) => setName(event.target.value)} data-testid="key-name" />
        {!nameOk && <span className="field__hint">Letters, numbers, dashes or underscores.</span>}
      </label>
      <p className="changes__note">Next, a small secure window opens for the key itself. It goes straight to Code Puppy and never shows in the Workshop.</p>
      <div className="modal__actions">
        <button type="button" className="button button--ghost" onClick={onBack}>
          Back
        </button>
        <button type="submit" className="button button--send" disabled={!provider || !nameOk || busy} data-testid="key-continue">
          Continue
        </button>
      </div>
    </form>
  )
}

/**
 * Connect an AI provider, progressively: the two most people want first (ChatGPT, Claude), and "More ways"
 * for Copilot, an API key, OpenRouter and vLLM. Code Puppy runs every sign-in and keeps every credential.
 * `intro`: shows the headline (settings has its own).
 */
export default function ProvidersPanel({ heading = true }) {
  const { overview, guided, flow, connect, startGuided, cancelGuided, problem } = useProviders()
  const [more, setMore] = useState(false)
  const [picked, setPicked] = useState(null) // a guided card, or 'api-key'
  const connected = overview.connections.accounts.some((a) => a.signedIn) || overview.connections.claude === 'signed-in'
  const busy = flow.active
  const cards = PROVIDER_CARDS.filter((card) => more || ['chatgpt', 'claude'].includes(card.id))
  const card = PROVIDER_CARDS.find((c) => c.id === picked)

  const choose = (item) => {
    if (item.connect === CONNECT.WINDOW && item.id !== 'api-key') return connect(item.id) // ChatGPT, Copilot: Code Puppy's own dialogs
    setPicked(item.id)
  }

  return (
    <div className="providers" data-testid="providers-panel">
      {heading && <h3 className="project-settings__heading">{connected ? 'Connected' : 'Your AI'}</h3>}
      <Connected overview={overview} connect={connect} />
      {problem && <p className="changes__note" role="alert">{problem}</p>}
      <h4 className="providers__sub-heading">{connected ? 'Connect another' : 'Connect one'}</h4>
      {picked === 'api-key' ? (
        <ApiKeyForm busy={busy} onBack={() => setPicked(null)} onStart={(provider, name) => (setPicked(null), connect('api-key', { provider, name }))} />
      ) : card?.connect === CONNECT.GUIDED ? (
        <>
          <Guided card={card} guided={guided} start={startGuided} cancel={cancelGuided} />
          <button type="button" className="button button--ghost button--small" onClick={() => setPicked(null)}>
            ← Other ways to connect
          </button>
        </>
      ) : (
        <div className="providers__cards" data-testid="provider-cards">
          {cards.map((item) => (
            <button key={item.id} type="button" className="provider-card" onClick={() => choose(item)} disabled={busy} data-testid={`connect-${item.id}`}>
              <strong>{item.label}</strong>
              <span>{item.blurb}</span>
            </button>
          ))}
          {!more && (
            <button type="button" className="provider-card provider-card--more" onClick={() => setMore(true)} data-testid="providers-more">
              <strong>More ways to connect</strong>
              <span>GitHub Copilot, an API key, OpenRouter, your own server…</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
