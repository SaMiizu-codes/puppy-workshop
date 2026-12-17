import { useCallback, useEffect, useState } from 'react'
import { askMain } from './ask-main.js'
import { useProviders } from './providers/useProviders.js'

/** Where each setting's choices come from (main asks Code Puppy). */
const CHOICES = Object.freeze({
  model: () => window.workshop.getModels(),
  agent: () => window.workshop.getAgents(),
})

/**
 * Code Puppy's model or agent (`setting`: 'model' or 'agent'). Both are Code
 * Puppy's own GLOBAL settings: picking one here changes it for every chat,
 * new chats and PowerShell too, exactly like `/model` or `/agent` in the
 * terminal. `choices` is Code Puppy's list with its `current` pick (asked
 * again whenever the puppy is ready, and after every change).
 */
export function useChatSetting({ project, openKey, puppy, setting }) {
  const { connection, chooseSetting } = puppy
  const [choices, setChoices] = useState(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const ready = connection.status === 'ready'
  const { refreshCount } = useProviders() // an AI was connected or a model added elsewhere: ask Code Puppy's list again

  const refresh = useCallback(() => {
    let current = true
    askMain(CHOICES[setting], { fallback: '' }).then((result) => current && result.ok && setChoices(result.choices))
    return () => {
      current = false
    }
  }, [setting])

  useEffect(() => (ready ? refresh() : undefined), [ready, refresh, refreshCount])
  useEffect(() => setProblem(''), [openKey])

  const choose = useCallback(
    async (value) => {
      setBusy(true)
      const outcome = await chooseSetting(project.id, setting, value)
      setBusy(false)
      setProblem(outcome.problem)
      if (outcome.current) setChoices((known) => (known ? { ...known, current: outcome.current } : known))
      refresh()
    },
    [chooseSetting, project.id, setting, refresh],
  )
  return { choices, chosen: choices?.current ?? null, choose, problem, busy, global: true }
}
