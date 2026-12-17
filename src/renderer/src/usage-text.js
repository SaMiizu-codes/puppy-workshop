// Code Puppy's usage, said plainly, and always saying WHERE a figure comes
// from: tokens are reported by the provider; a cost is Code Puppy's own
// estimate (tokens x its price list), never a bill. Pure, so it's easy to test.

const number = (value) => value.toLocaleString('en-US')

/** What a cost figure is, in words. */
export const COST_NOTE =
  'Code Puppy\u2019s own estimate from the tokens used and its price list. It is not a bill, and on a Claude or ChatGPT plan it is not what you are charged.'
/** What the Workshop honestly knows about allowance. */
export const ALLOWANCE_NOTE =
  'Remaining allowance and reset times are not provided by Code Puppy or your provider, so none are shown. When a provider says when a limit resets, it is shown in the message at that moment.'

export const dollars = (cost) => (cost > 0 && cost < 0.0001 ? '<$0.0001' : `$${cost.toFixed(4)}`)

/** Always an estimate ("at least" when some model has no price); '' when Code Puppy sent none. */
export function costText(cost, lowerBound = false) {
  if (cost == null) return ''
  return `estimated cost ${lowerBound ? 'at least ' : ''}${dollars(cost)}`
}

/** "12,345 of 200,000 tokens (6%)" or "50 tokens"; '' when not reported. */
export function contextText(usage) {
  if (usage?.contextTokens == null) return ''
  if (!usage.contextWindow) return `${number(usage.contextTokens)} tokens`
  return `${number(usage.contextTokens)} of ${number(usage.contextWindow)} tokens (${Math.round((100 * usage.contextTokens) / usage.contextWindow)}%)`
}

/** "1,200 in, 340 out, 3 requests" from provider-reported counts; '' when nothing was reported. */
export function tokensText(tokens) {
  if (!tokens || (!tokens.inputTokens && !tokens.outputTokens && !tokens.requests)) return ''
  const requests = tokens.requests === 1 ? '1 request' : `${number(tokens.requests)} requests`
  return `${number(tokens.inputTokens)} in, ${number(tokens.outputTokens)} out, ${requests}`
}

/** The line above a chat; '' when Code Puppy hasn't reported anything yet. */
export function usageText(usage) {
  if (!usage) return ''
  const context = contextText(usage)
  return [context && `Context ${context}`, costText(usage.cost, usage.costIsLowerBound)].filter(Boolean).join(' \u00b7 ')
}
