// The sign-ins the Workshop starts, as Code Puppy's own settings actions with the answers the Workshop
// already knows filled in (so nobody scrolls a list of 40 providers to find ChatGPT). Anything a plan does
// not answer reaches the window as Code Puppy's own dialog.
import { ACCOUNT_NAME } from '../../shared/providers.js'
import { FriendlyError } from '../friendly-error.js'

const exactly = (text) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
const choose = (title, answer) => ({ kind: 'choose', title, answer })
const text = (title, answer) => ({ kind: 'text', title, answer })

const ADD_ACCOUNT = exactly('Add an account')

/** A choose dialog's answer: the option whose value is `value` (or the first one that starts with it). */
const optionNamed = (value) => (dialog) => (dialog.options.find((o) => o.value === value) ?? dialog.options.find((o) => o.value.startsWith(value)))?.value ?? null

const subscription = (kind, login, heading) => ({ kind, heading, command: 'login', script: [choose(ADD_ACCOUNT, optionNamed(login))] })

export const PLAN_KINDS = Object.freeze(['chatgpt', 'copilot', 'api-key', 'add-model', 'manage-account'])

/**
 * A plan for `kind`:
 *   chatgpt, copilot: the browser (or device code) sign-ins Code Puppy runs itself.
 *   api-key `{ provider, name }`: Add an account, with the account's name; the key itself is typed in the secure window.
 *   manage-account `{ key }`: Code Puppy's own row for one account (rename it, sign out), asking through its own dialogs.
 *   add-model `{ provider, account }`: Code Puppy's own "Add a model" (the model is picked in the window; the account is the one just made).
 */
export function planFor(kind, params = {}) {
  switch (kind) {
    case 'chatgpt':
      return subscription(kind, 'openai-codex', 'Sign in with ChatGPT')
    case 'copilot':
      return subscription(kind, 'github-copilot', 'Sign in with GitHub Copilot')
    case 'api-key': {
      const { provider, name } = params
      if (typeof provider !== 'string' || !/^[a-z0-9][a-z0-9/_-]{0,60}$/.test(provider)) throw new FriendlyError('Pick a provider first.')
      if (typeof name !== 'string' || !ACCOUNT_NAME.test(name)) throw new FriendlyError('Give the connection a short name: letters, numbers, dashes or underscores.')
      return {
        kind,
        heading: `Connect ${provider} with an API key`,
        command: 'login',
        script: [choose(ADD_ACCOUNT, optionNamed(provider)), text(/^Name the new .* account$/, () => name)],
      }
    }
    case 'add-model': {
      const { provider, account } = params
      if (typeof provider !== 'string' || !/^[a-z0-9][a-z0-9/_-]{0,60}$/.test(provider)) throw new FriendlyError('Pick a provider first.')
      const accountOption = (dialog) => (account ? dialog.options.find((o) => o.value.startsWith(`${provider}@${account}:`)) : null)?.value ?? dialog.options[0]?.value ?? null
      return {
        kind,
        heading: `Pick a ${provider} model`,
        command: 'model',
        script: [choose(/^Add a model: provider$/, optionNamed(provider)), choose(/^Which .* account\?$/, accountOption)],
      }
    }
    case 'manage-account':
      if (typeof params.key !== 'string' || !params.key) throw new FriendlyError('Pick an account first.')
      return { kind, heading: 'Manage this account', command: 'accounts', key: params.key, script: [] }
    default:
      throw new FriendlyError('That kind of sign-in is not offered.')
  }
}
