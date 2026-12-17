// What the Workshop knows about AI providers, in one pure place (main and window both use it): how each
// one connects, how Code Puppy's own account and model lists are read, and which models are READY, meaning an
// account behind them is really signed in, as opposed to merely listed. Nothing here touches a credential:
// Code Puppy keeps them, and its forms only ever say "signed in".

/** How a provider connects in the Workshop. `window`: the Workshop shows Code Puppy's own dialogs. `guided`: Code Puppy only signs this one in from a terminal. */
export const CONNECT = Object.freeze({ WINDOW: 'window', GUIDED: 'guided' })

/**
 * The providers offered up front (progressive disclosure: the long list of API-key providers only appears
 * once someone chooses "An API key"). `login` is Code Puppy's own name for the sign-in.
 */
export const PROVIDER_CARDS = Object.freeze([
  Object.freeze({ id: 'chatgpt', label: 'ChatGPT', login: 'openai-codex', provider: 'openai-codex', connect: CONNECT.WINDOW, blurb: 'Sign in with your ChatGPT account in your browser.' }),
  Object.freeze({ id: 'claude', label: 'Claude', login: 'claude-code', provider: 'claude-code', connect: CONNECT.GUIDED, blurb: 'Sign in with your Claude account. Code Puppy does this one in a small terminal window; the Workshop walks you through it.' }),
  Object.freeze({ id: 'copilot', label: 'GitHub Copilot', login: 'github-copilot', provider: 'github-copilot', connect: CONNECT.WINDOW, blurb: 'Sign in with GitHub using a short code.' }),
  Object.freeze({ id: 'api-key', label: 'An API key', login: null, provider: null, connect: CONNECT.WINDOW, blurb: 'Anthropic, OpenAI, Google, Mistral, Groq and more, with a key you already have.' }),
  Object.freeze({ id: 'openrouter', label: 'OpenRouter', login: 'openrouter', provider: 'openrouter', connect: CONNECT.GUIDED, blurb: 'Code Puppy connects OpenRouter from its terminal; the Workshop opens it for you.' }),
  Object.freeze({ id: 'vllm', label: 'vLLM (your own server)', login: 'vllm', provider: 'vllm', connect: CONNECT.GUIDED, blurb: 'Code Puppy connects a vLLM server from its terminal; the Workshop opens it for you.' }),
])

/** Providers that sign in as a subscription or account (their default account has no environment key). */
export const SUBSCRIPTIONS = Object.freeze(['openai-codex', 'github-copilot', 'claude-code', 'openrouter', 'vllm'])

/** Providers that are not model makers' API-key providers in the picker. */
const NOT_KEYED = new Set(SUBSCRIPTIONS)

export const cardOf = (id) => PROVIDER_CARDS.find((card) => card.id === id) ?? null

/**
 * Providers that take an API key (the names are Code Puppy's own). A few come first; the rest are one click away.
 * A provider Code Puppy 1.0.6 doesn't offer simply fails with a plain message, so this list never has to be exact.
 */
export const API_KEY_PROVIDERS = Object.freeze([
  ['anthropic', 'Anthropic (Claude API)', true],
  ['openai', 'OpenAI', true],
  ['google', 'Google (Gemini)', true],
  ['mistral', 'Mistral', true],
  ['groq', 'Groq', true],
  ['xai', 'xAI (Grok)', true],
  ['deepseek', 'DeepSeek', true],
  ['cohere', 'Cohere', false],
  ['cerebras', 'Cerebras', false],
  ['deepinfra', 'DeepInfra', false],
  ['huggingface', 'Hugging Face', false],
  ['moonshotai', 'Moonshot AI', false],
  ['zai', 'Z.ai', false],
  ['meta', 'Meta', false],
  ['bedrock', 'Amazon Bedrock', false],
  ['google-cloud', 'Google Cloud (Vertex)', false],
  ['cloudflare', 'Cloudflare', false],
  ['heroku', 'Heroku', false],
  ['crusoe', 'Crusoe', false],
  ['synthetic', 'Synthetic', false],
].map(([id, label, popular]) => Object.freeze({ id, label, popular })))

// ---------- reading Code Puppy's own forms ----------

const SIGNED_IN = /^signed in\b/i

/**
 * `/accounts` (or `/login`) form rows → [{ login, provider, profile, label, signedIn }]. A row is an account;
 * the row that adds one is skipped. `value` says "signed in" (a credential file exists; nothing was decrypted).
 */
export function accountsOf(form) {
  const accounts = []
  for (const field of form?.fields ?? []) {
    if (!field || typeof field.key !== 'string' || field.key === 'add') continue
    const login = field.key.replace(/:/g, '/')
    const [provider, profile = null] = login.split('@')
    accounts.push({ login, provider, profile, label: String(field.label ?? login).slice(0, 120), signedIn: SIGNED_IN.test(String(field.value ?? '')) })
  }
  return accounts
}

/** `/keys` form rows → saved key NAMES (never a value: the form has none). */
export function keyNamesOf(form) {
  return (form?.fields ?? []).filter((field) => field && typeof field.key === 'string' && field.key !== 'add').map((field) => String(field.key).slice(0, 120))
}

/** `/claude_code status` says "Signed in to Claude Code; ..." or "Not signed in ...": 'signed-in' | 'signed-out' | 'unknown'. */
export function claudeStateOf(text) {
  const said = String(text ?? '')
  if (/^signed in\b/i.test(said)) return 'signed-in'
  if (/^not signed in\b/i.test(said)) return 'signed-out'
  return 'unknown'
}

// ---------- models: listed is not the same as usable ----------

/** `provider@profile:model` → { provider, profile, model } (no colon: nothing known). */
export function parseModelName(name) {
  const text = String(name ?? '')
  const colon = text.indexOf(':')
  if (colon <= 0) return { provider: '', profile: null, model: text }
  const [provider, profile = null] = text.slice(0, colon).split('@')
  return { provider, profile, model: text.slice(colon + 1) }
}

/**
 * Is a model READY? `connections`: { accounts, claude }.
 *  - 'ready'         a signed-in account for exactly that provider (and account name, if the model names one)
 *  - 'needs-sign-in' a subscription provider with no signed-in account (its default model is listed on a new install!)
 *  - 'unknown'       an API-key provider with no saved account: it may use a key from the environment, which
 *                    Code Puppy only finds out by trying, so the Workshop says so instead of guessing
 */
export function modelState(name, connections) {
  const { provider, profile } = parseModelName(name)
  if (!provider) return 'unknown'
  if (provider === 'claude-code' && !profile) return connections?.claude === 'signed-in' ? 'ready' : connections?.claude === 'unknown' ? 'unknown' : 'needs-sign-in'
  const signedIn = (connections?.accounts ?? []).some((a) => a.signedIn && a.provider === provider && (profile ? a.profile === profile : a.profile === null))
  if (signedIn) return 'ready'
  return NOT_KEYED.has(provider) ? 'needs-sign-in' : 'unknown'
}

export const MODEL_STATE_WORDS = Object.freeze({
  ready: 'ready',
  'needs-sign-in': 'needs sign-in',
  unknown: 'can’t tell yet',
})

/** { models: [{ value, name }], current } → the same with each model's `state` and `provider`. */
export function withStates(choices, connections) {
  return { ...choices, models: (choices?.models ?? []).map((m) => ({ ...m, provider: parseModelName(m.value).provider, state: modelState(m.value, connections) })) }
}

/** Models grouped for a list: ready first, then the ones that can't be told, then those needing a sign-in. */
export function groupModels(models) {
  const group = (state) => models.filter((m) => m.state === state)
  return [
    { state: 'ready', title: 'Ready to use', models: group('ready') },
    { state: 'unknown', title: 'Not sure yet (uses a key from your computer’s environment, if there is one)', models: group('unknown') },
    { state: 'needs-sign-in', title: 'Needs a sign-in first', models: group('needs-sign-in') },
  ].filter((entry) => entry.models.length)
}

// ---------- the sign-in link Code Puppy shows while it waits ----------

/** Hosts a sign-in link may point at. Code Puppy produces the link; the Workshop only opens one it recognises. */
const LINK_HOSTS = [
  { host: 'auth.openai.com' },
  { host: 'github.com', path: /^\/login\/(device|oauth)/ },
  { host: 'claude.ai' },
  { host: 'claude.com' },
  { host: 'anthropic.com' },
]

/** The first https link in some text, or null. */
export function firstLink(text) {
  const match = /https:\/\/[^\s<>"'`]+/.exec(String(text ?? ''))
  return match ? match[0].replace(/[.,;)]+$/, '') : null
}

/** A link the Workshop will open in the browser: https, a known sign-in host, no credentials in it. */
export function isSignInLink(link) {
  let url
  try {
    url = new URL(link)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false
  const host = url.hostname.toLowerCase()
  return LINK_HOSTS.some((rule) => (host === rule.host || host.endsWith(`.${rule.host}`)) && (!rule.path || rule.path.test(url.pathname)))
}

/** The text of a waiting dialog without its link line, so the window can show the rest (a device code) beside a button. */
export function withoutLink(text, link) {
  return String(text ?? '').replace(link ?? '', '').replace(/\n{3,}/g, '\n\n').trim()
}

// ---------- names ----------

/** A name for an account or a saved key: letters, digits, dash, underscore. */
export const ACCOUNT_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/

// ---------- what Code Puppy says when it can't do a sign-in in the window ----------

/** "Sign in to claude-code in the terminal: /login claude-code." → true (so the card turns into the guided one). */
export const needsTerminal = (message) => /\bin the terminal\b/i.test(String(message ?? ''))
