// What the window shows for one engine event of a turn: words, thoughts and
// tool steps, as the `update` payloads of EnginePuppy ({ type: text | thought | tool }).
// Pure apart from `turn.items` (what the turn has shown so far), so it is easy to test.
import { describeTool, TOOL_STATUS } from './describe.js'

const OUTPUT_TAIL = 4000
const PROBLEM_CHARS = 300

const toolStep = (id, name, args, status) => ({ type: 'tool', id, ...describeTool(name, args), status })

const toolDone = (id, state, text) => {
  const status = TOOL_STATUS[state] ?? 'completed'
  return { type: 'tool', id, status, ...(status === 'failed' ? { problem: text.slice(0, PROBLEM_CHARS) } : {}) }
}

function itemUpdates(turn, item) {
  if (!item || item.kind === 'user' || item.kind === 'turn') return []
  turn.items.set(item.id, { kind: item.kind, name: item.tool?.name ?? '' })
  if (item.kind === 'assistant' && item.text) return [{ type: 'text', text: item.text }]
  if (item.kind === 'thinking' && item.text) return [{ type: 'thought', text: item.text }]
  if (item.kind === 'tool') return [toolStep(item.id, item.tool.name, item.tool.args, TOOL_STATUS[item.tool.state] ?? 'in_progress')]
  return []
}

/** The updates for `event` in `turn` ([] for events that show nothing, or that are not about what the turn shows). */
export function turnUpdates(turn, event) {
  switch (event.type) {
    case 'item':
      return itemUpdates(turn, event.item)
    case 'delta': {
      const kind = turn.items.get(event.itemId)?.kind
      if (kind === 'assistant') return [{ type: 'text', text: event.text }]
      return kind === 'thinking' ? [{ type: 'thought', text: event.text }] : []
    }
    case 'tool-args': {
      const known = turn.items.get(event.itemId)
      return known ? [toolStep(event.itemId, known.name, event.args, 'in_progress')] : []
    }
    case 'tool-output': {
      const known = turn.items.get(event.itemId)
      if (!known) return []
      known.output = `${known.output ?? ''}${event.text}`
      return [{ type: 'tool', id: event.itemId, output: known.output.slice(-OUTPUT_TAIL) }]
    }
    case 'diff':
      return [{ type: 'tool', id: event.itemId, output: event.diff.diff.slice(0, OUTPUT_TAIL), paths: event.diff.path ? [event.diff.path] : [] }]
    case 'tool-done':
      return [toolDone(event.itemId, event.state, event.text)]
    case 'sub-call':
      return [toolStep(`${event.itemId}:${event.call.id}`, event.call.name, event.call.args, 'in_progress')]
    case 'sub-call-done':
      return [toolDone(`${event.itemId}:${event.callId}`, event.state, event.text)]
    default:
      return []
  }
}
