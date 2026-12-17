import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { askMain } from '../ask-main.js'

// What the window knows about AI providers (main/providers/service.js): what is connected, which models are
// ready, the sign-in being run and the guided terminal sign-in. Credentials are never here: Code Puppy keeps
// them, and a key is typed in the secure window.

const TROUBLE = 'Code Puppy couldn’t answer about its AI providers just now.'
const IDLE_FLOW = Object.freeze({ active: false, finished: false })
const IDLE_GUIDED = Object.freeze({ active: false, state: 'idle' })
const EMPTY = Object.freeze({ connections: { accounts: [], keys: [], claude: 'unknown' }, choices: { models: [], current: null } })

export const ProvidersContext = createContext(null)
export const useProviders = () => useContext(ProvidersContext) ?? { overview: EMPTY, flow: IDLE_FLOW, guided: IDLE_GUIDED, loaded: false, refreshCount: 0 }

/** True when something is signed in (an account, Claude Code, or a saved key). */
export const hasConnection = (overview) => {
  const { accounts, claude, keys } = overview.connections
  return accounts.some((a) => a.signedIn) || claude === 'signed-in' || keys.length > 0
}

export function useProvidersState() {
  const [overview, setOverview] = useState(EMPTY)
  const [flow, setFlow] = useState(IDLE_FLOW)
  const [guided, setGuided] = useState(IDLE_GUIDED)
  const [loaded, setLoaded] = useState(false)
  const [problem, setProblem] = useState('')
  const [refreshCount, setRefreshCount] = useState(0) // changes whenever the lists may have changed (a model list elsewhere refetches on it)
  const mounted = useRef(true)
  const next = useRef(null) // an API key just saved: Code Puppy's own "Add a model" follows, so the key is usable

  const refresh = useCallback(async (attempt = 1) => {
    const answer = await askMain(() => window.workshop.getProviders(), { fallback: TROUBLE })
    if (!mounted.current) return
    if (!answer.ok && attempt < 3) {
      // Code Puppy may still be waking up: ask again quietly before saying anything.
      setTimeout(() => refresh(attempt + 1), 1500)
      return
    }
    if (answer.ok) {
      setOverview(answer.overview)
      setFlow(answer.overview.flow)
      setGuided(answer.overview.guided)
      setProblem('')
    } else {
      setProblem(answer.message)
    }
    setLoaded(true)
    setRefreshCount((count) => count + 1)
  }, [])

  useEffect(() => {
    mounted.current = true
    refresh()
    const unsubscribe = window.workshop.onEvent(({ type, payload }) => {
      if (type === 'auth-flow') {
        setFlow(payload)
        if (payload.finished && payload.kind === 'api-key') {
          const after = next.current
          next.current = null
          if (payload.ok && after) window.workshop.connectProvider('add-model', after).catch(() => {})
        }
      }
      else if (type === 'guided-signin') setGuided(payload)
      else if (type === 'providers-changed') refresh()
    })
    return () => {
      mounted.current = false
      unsubscribe()
    }
  }, [refresh])

  const run = useCallback(async (call, fallback) => {
    const answer = await askMain(call, { fallback })
    setProblem(answer.ok ? '' : answer.message)
    return answer
  }, [])

  const actions = {
    refresh,
    connect: (kind, details) => {
      if (kind === 'api-key') next.current = { provider: details.provider, account: details.name }
      return run(() => window.workshop.connectProvider(kind, details), 'That sign-in couldn’t be started.')
    },
    answer: (dialogId, value) => run(() => window.workshop.answerAuth(dialogId, value), 'Code Puppy didn’t get that answer.'),
    cancel: () => run(() => window.workshop.cancelAuth(), ''),
    dismiss: () => run(() => window.workshop.dismissAuth(), ''),
    reopenLink: () => run(() => window.workshop.reopenSignInLink(), ''),
    startGuided: (kind) => run(() => window.workshop.startGuidedSignIn(kind), 'The Code Puppy window couldn’t be opened.'),
    cancelGuided: () => run(() => window.workshop.cancelGuidedSignIn(), ''),
    setDefaultModel: (model) => run(() => window.workshop.setDefaultModel(model), 'Code Puppy couldn’t switch models just now.'),
  }
  return { overview, flow, guided, loaded, problem, refreshCount, ...actions }
}
