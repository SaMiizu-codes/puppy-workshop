import { groupModels } from '../../../shared/providers.js'
import { useProviders } from '../providers/useProviders.js'

/**
 * Code Puppy's model, under the topbar where it has always been. `choices` is
 * Code Puppy's own list ({ models, current }), or null while it is still being
 * fetched. It is Code Puppy's global setting, exactly like `/model NAME`:
 * switching here switches the chat being looked at now and becomes the model
 * for new chats and PowerShell. Never switched by itself.
 *
 * Always on screen: with no models it says so (and what to do), the model in
 * use (as Code Puppy reports it for this chat) and `extra` (the usage button)
 * still show. `readOnly`: an old chat that can't be written to.
 */
export const MODEL_GLOBAL_NOTE = 'Code Puppy\u2019s setting: switching here also changes it for new chats and in PowerShell.'
export const NO_MODELS_NOTE = 'Code Puppy has no models to offer yet. Sign in with /login (or add a key with /keys) in PowerShell, then come back: it is picked up on the next message.'

function ModelList({ choices, chosen, onChoose, disabled }) {
  const { overview } = useProviders()
  const loading = choices === null
  const models = choices?.models ?? []
  const empty = models.length === 0
  // Listed is not usable: models are grouped by whether an account is really signed in behind them.
  const states = new Map(overview.choices.models.map((m) => [m.value, m.state]))
  const known = models.length > 0 && models.every((m) => states.has(m.value))
  const groups = known ? groupModels(models.map((m) => ({ ...m, state: states.get(m.value) }))) : [{ state: 'all', title: null, models }]
  return (
    <label className="chat-settings__model" title={MODEL_GLOBAL_NOTE}>
      <span className="chat-settings__label">Model</span>
      <select
        id="workshop-model-select"
        className="chat-settings__select"
        value={empty ? '' : (chosen ?? '')}
        disabled={disabled || empty}
        onChange={(event) => event.target.value && onChoose(event.target.value)}
        data-testid="chat-model"
        data-state={loading ? 'loading' : empty ? 'empty' : 'ready'}
        aria-describedby="chat-model-note"
      >
        {loading && <option value="">Finding models…</option>}
        {!loading && empty && <option value="">No models available</option>}
        {!empty && !chosen && <option value="">Choose a model…</option>}
        {groups.map((group) => {
          const options = group.models.map((model) => (
            <option key={model.value} value={model.value}>
              {model.name}
              {group.state === 'needs-sign-in' ? ' · needs sign-in' : ''}
            </option>
          ))
          return group.title ? (
            <optgroup key={group.state} label={group.state === 'ready' ? 'Ready to use' : group.state === 'unknown' ? 'Not sure yet' : 'Needs a sign-in first'}>
              {options}
            </optgroup>
          ) : (
            options
          )
        })}
      </select>
    </label>
  )
}

export default function ChatModel({ choices, chosen, onChoose, problem = '', busy = false, readOnly = false, inUse = '', extra = null }) {
  const noModels = choices !== null && !choices?.models?.length
  return (
    <div className="chat-settings" data-testid="chat-settings">
      <ModelList choices={choices} chosen={chosen} onChoose={onChoose} disabled={busy || readOnly} />
      {inUse && (
        <span className="chat-settings__inuse" data-testid="model-in-use" title="The model Code Puppy reports it is using for this chat">
          In use: <strong>{inUse}</strong>
        </span>
      )}
      {extra}
      <p id="chat-model-note" className="chat-settings__note" data-testid="chat-model-note">
        {noModels ? NO_MODELS_NOTE : readOnly ? 'This old chat is read-only: open a new chat to change the model.' : MODEL_GLOBAL_NOTE}
      </p>
      {problem && (
        <p className="chat-settings__note chat-settings__note--problem" role="alert" data-testid="chat-model-problem">
          {problem}
        </p>
      )}
    </div>
  )
}
