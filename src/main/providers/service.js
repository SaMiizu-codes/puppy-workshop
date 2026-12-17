// What the window knows about AI providers: what is connected, which models are really ready, and the
// sign-ins in progress. Everything is read from Code Puppy's own forms and commands; the Workshop adds nothing
// of its own (no credential is read, copied or stored here).
import { EventEmitter } from 'node:events'
import { accountsOf, cardOf, claudeStateOf, keyNamesOf, withStates } from '../../shared/providers.js'
import { FriendlyError } from '../friendly-error.js'
import { AUTH_FLOW } from './auth-flow.js'
import { GUIDED_SIGNIN } from './guided-console.js'
import { planFor } from './plans.js'

const CLAUDE_CACHE_MS = 4000
const CHANGED_DEBOUNCE_MS = 250

export class ProviderService extends EventEmitter {
  #engine
  #puppy
  #flow
  #guided
  #claude = { at: 0, state: 'unknown' }
  #timer = null

  /** `engine`: the Engine; `puppy`: the EnginePuppy (model list, setting the model); `flow`: AuthFlow; `guided`: GuidedSignIn. */
  constructor({ engine, puppy, flow, guided }) {
    super()
    this.#engine = engine
    this.#puppy = puppy
    this.#flow = flow
    this.#guided = guided
    flow.on(AUTH_FLOW, (view) => this.emit('auth-flow', view))
    flow.on('finished', ({ ok }) => ok && this.#changed())
    engine.on('event', (event) => event.type === 'settings-changed' && this.#changed())
    engine.on('state', ({ state }) => state === 'ready' && this.#changed()) // the window asked before Code Puppy was up: ask again
    if (guided) this.attachGuided(guided)
  }

  /** The guided console sign-in (made after this, because it asks this service whether a provider is connected). */
  attachGuided(guided) {
    this.#guided = guided
    guided.on(GUIDED_SIGNIN, (view) => this.emit('guided-signin', view))
    guided.on('ended', ({ state }) => state === 'done' && this.#changed())
  }

  /** { accounts, keys, claude }: what Code Puppy says is connected. Names and "signed in" only. */
  async connections({ fresh = false } = {}) {
    const [accountsForm, keysForm, claude] = await Promise.all([
      this.#engine.accountsForm().catch(() => null),
      this.#engine.keysForm().catch(() => null),
      this.claudeState(fresh),
    ])
    return { accounts: accountsOf(accountsForm), keys: keyNamesOf(keysForm), claude }
  }

  /** Claude Code keeps its own sign-in, so Code Puppy's own `/claude_code status` is asked (briefly remembered). */
  async claudeState(fresh = false) {
    if (!fresh && Date.now() - this.#claude.at < CLAUDE_CACHE_MS) return this.#claude.state
    let state = 'unknown'
    try {
      const id = await this.#engine.defaultSessionId()
      const { notice } = await this.#engine.command(id, '/claude_code status', { timeoutMs: 6000 })
      state = notice?.level === 'error' ? 'unknown' : claudeStateOf(notice?.text)
    } catch {
      state = 'unknown'
    }
    this.#claude = { at: Date.now(), state }
    return state
  }

  /** Is this provider signed in now? (what a guided sign-in waits for) */
  async isConnected(kind) {
    const card = cardOf(kind)
    if (!card) return false
    if (kind === 'claude') return (await this.claudeState(true)) === 'signed-in'
    const accounts = (await this.connections({ fresh: true })).accounts
    return accounts.some((account) => account.signedIn && account.provider === card.provider)
  }

  /** Everything the Providers screens draw: { connections, choices (models with their state), flow, guided }. */
  async overview() {
    const connections = await this.connections()
    const choices = await this.#puppy.modelChoices().then((c) => withStates(c, connections), () => ({ models: [], current: null }))
    return { connections, choices, flow: this.#flow.view, guided: this.#guided?.view ?? { active: false, state: 'idle' } }
  }

  /** Start a sign-in Code Puppy runs in the window: 'chatgpt' | 'copilot' | 'api-key' | 'add-model' | 'manage-account'. */
  async connect(kind, params) {
    if (kind === 'manage-account') {
      // Only an account Code Puppy itself lists can be managed; its own menu row is what runs.
      const known = (await this.connections()).accounts.find((account) => account.login === params.account)
      if (!known) throw new FriendlyError('That account isn’t in Code Puppy’s list any more.')
      params = { key: known.login.replace(/\//g, ':') }
    }
    return this.#flow.start(planFor(kind, params))
  }

  /** Make a model Code Puppy's current one (its own global `/model NAME`); never done by itself. */
  async setDefaultModel(model) {
    if (typeof model !== 'string' || !model) throw new FriendlyError('Pick a model from the list.')
    try {
      return await this.#puppy.applySetting(null, 'model', model)
    } catch (error) {
      throw new FriendlyError(`Code Puppy couldn’t switch to ${model}: ${error?.message ?? error}`)
    }
  }

  #changed() {
    this.#claude.at = 0
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => this.emit('providers-changed', {}), CHANGED_DEBOUNCE_MS)
    this.#timer.unref?.()
  }
}
