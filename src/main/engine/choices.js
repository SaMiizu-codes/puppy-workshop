// The model and agent choices, read from Code Puppy's own answers. Both are
// Code Puppy's GLOBAL settings (M0): `/model NAME` switches the chat it is
// typed in now and becomes the default for new chats and PowerShell;
// `/agent NAME` is saved as the agent every chat runs as. The Workshop says
// so, and never pretends a choice is per chat.

const MAX_NAME_CHARS = 200

/**
 * The model form (`GET …/commands/model/fields`, as M0 recorded it): its
 * `model` field holds the current model and the saved ones as choices.
 * Returns { models: [{ value, name }], current }.
 */
export function modelChoicesOf(form) {
  const field = (form?.fields ?? []).find((candidate) => candidate?.key === 'model')
  const usable = (value) => typeof value === 'string' && value.length > 0 && value.length <= MAX_NAME_CHARS && value !== '(not set)'
  const models = []
  const seen = new Set()
  for (const choice of field?.choices ?? []) {
    if (!usable(choice?.value) || seen.has(choice.value)) continue
    seen.add(choice.value)
    models.push({ value: choice.value, name: usable(choice.label) ? choice.label : choice.value })
  }
  const current = usable(field?.value) ? field.value : null
  if (current && !seen.has(current)) models.unshift({ value: current, name: current })
  return { models, current }
}

/** Agent names `/agent NAME` takes (as Code Puppy's own find() matches them: one plain word). */
export const AGENT_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/

/**
 * `/agent list`'s text (code_puppy/agents/plugin.py `listing`):
 *   Agents (switch with /agent NAME, pin a model with /agent pin):
 *   * code-puppy  (model) Code Puppy - The default agent
 *     planning          Planning Agent - Plans things
 * Returns { agents: [{ name, display, description, model }], current }.
 */
export function agentChoicesOf(text) {
  const agents = []
  let current = null
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const match = /^([* ]) (\S+)\s+(?:(?:\(([^)]*)\)|-> (\S+))\s+)?(.*?)(?: - (.*))?$/.exec(line)
    if (!match || line.startsWith('Agents ')) continue
    const [, marker, name, savedModel, pinnedModel, display, description] = match
    if (!AGENT_NAME.test(name)) continue
    agents.push({ name, display: display.trim() || name, description: (description ?? '').trim(), model: pinnedModel ?? savedModel ?? null })
    if (marker === '*') current = name
  }
  return { agents, current }
}

/** "Switched to Planning Agent (planning). …" → 'planning' (the agent `/agent NAME` switched to), or null. */
export function switchedAgentOf(text) {
  const match = /^Switched to .* \(([^)\s]+)\)\./.exec(String(text ?? ''))
  return match && AGENT_NAME.test(match[1]) ? match[1] : null
}
