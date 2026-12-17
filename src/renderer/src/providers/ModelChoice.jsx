import { useState } from 'react'
import { groupModels, MODEL_STATE_WORDS } from '../../../shared/providers.js'
import { hasConnection, useProviders } from './useProviders.js'

/**
 * Pick the model Code Puppy uses by default (its own global setting, the same `/model NAME` as in PowerShell).
 * A model being LISTED does not mean it can be used: a new Code Puppy lists a ChatGPT model for everybody. So
 * models are grouped by whether an account is really signed in behind them, and nothing is switched until asked.
 */
export default function ModelChoice({ onChosen }) {
  const { overview, setDefaultModel } = useProviders()
  const { models, current } = overview.choices
  const [saying, setSaying] = useState('')
  const [busy, setBusy] = useState(false)
  const groups = groupModels(models)
  const connected = hasConnection(overview)
  const ready = models.filter((m) => m.state === 'ready')

  const choose = async (model) => {
    setBusy(true)
    const answer = await setDefaultModel(model)
    setBusy(false)
    setSaying(answer.ok ? `Now using ${model}.` : answer.message)
    if (answer.ok) onChosen?.(model)
  }

  if (!connected && !ready.length) {
    return (
      <p className="changes__note" data-testid="model-choice-none">
        No model is ready yet because nothing is connected. Once you connect an AI you’ll choose here. (The list may still show a model; that is just Code Puppy’s starting default, and it can’t answer until you sign in.)
      </p>
    )
  }
  return (
    <div className="model-choice" data-testid="model-choice">
      <p className="model-choice__now" data-testid="model-current">
        Using now: <strong>{current ?? 'nothing chosen'}</strong>
        {current && ` (${MODEL_STATE_WORDS[models.find((m) => m.value === current)?.state ?? 'unknown']})`}
      </p>
      {groups.map((group) => (
        <fieldset key={group.state} className="model-choice__group" data-state={group.state}>
          <legend>{group.title}</legend>
          <ul>
            {group.models.map((model) => (
              <li key={model.value}>
                <button type="button" className={`choice-row${model.value === current ? ' choice-row--on' : ''}`} disabled={busy} onClick={() => choose(model.value)} data-testid={`model-${model.value}`}>
                  <strong>{model.name}</strong>
                  {model.value === current && <span>in use</span>}
                </button>
              </li>
            ))}
          </ul>
        </fieldset>
      ))}
      {saying && <p className="changes__note" role="status" data-testid="model-choice-said">{saying}</p>}
    </div>
  )
}
