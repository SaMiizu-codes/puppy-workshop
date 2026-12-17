// What Code Puppy is doing right now, across every chat the Workshop has open
// and the tasks they delegated, built ONLY from what the engine reports
// (status rows, turn ends, live sessions, task updates). Nothing is guessed:
// a figure Code Puppy didn't send stays null, and the window says so.
//
// What the engine can and can't tell us (pax 0.81, protocol 2):
//   tokens   reported by the provider (per request), summed per turn.
//   cost     Code Puppy's own estimate: tokens x its price list, `lower bound`
//            when some model has no price. It is not a bill, and on a plan
//            (Claude / ChatGPT sign-in) it is not what is charged.
//   limits   no remaining allowance or reset time is sent. A reset time only
//            ever comes from a provider's own error text (shared/friendly-errors).
//   others   chats running in OTHER processes (PowerShell) can't be seen on
//            Windows, so "active chats" means this Workshop's engine only.

const EMPTY_TOKENS = Object.freeze({ inputTokens: 0, outputTokens: 0, requests: 0 })
const add = (total, usage) => ({
  inputTokens: total.inputTokens + (usage?.inputTokens ?? 0),
  outputTokens: total.outputTokens + (usage?.outputTokens ?? 0),
  requests: total.requests + (usage?.requests ?? 0),
})

export class Workload {
  #sessions = new Map() // id -> { id, title, busy, model, activity, context..., cost, tokens, running }
  #tasks = new Map() // session id -> Map(task id -> task)
  #last = ''

  #session(id) {
    if (!this.#sessions.has(id)) {
      this.#sessions.set(id, { id, title: null, busy: false, model: '', activity: '', contextTokens: null, contextWindow: null, cost: null, costIsLowerBound: false, streamedTokens: 0, tokens: EMPTY_TOKENS, running: null })
    }
    return this.#sessions.get(id)
  }

  #patch(id, changes) {
    this.#sessions.set(id, { ...this.#session(id), ...changes })
  }

  #statusPatch(status) {
    return {
      ...(status.model ? { model: status.model } : {}),
      activity: status.activity ?? '',
      contextTokens: status.contextTokens,
      contextWindow: status.contextWindow,
      cost: status.cost,
      costIsLowerBound: status.costIsLowerBound,
      streamedTokens: status.streamedTokens ?? 0,
      running: status.run ?? null,
    }
  }

  /** Take one Workshop event (adapters/web-v2.js). Returns true when what the window shows changed. */
  apply(event) {
    const id = event.sessionId
    switch (event.type) {
      case 'snapshot': {
        this.#patch(id, { title: event.session?.title ?? null, busy: event.running === true, ...(event.status ? this.#statusPatch(event.status) : {}) })
        this.#tasks.set(id, new Map((event.tasks ?? []).map((task) => [task.id, task])))
        break
      }
      case 'status':
        if (!id || !event.status) return false
        this.#patch(id, this.#statusPatch(event.status))
        break
      case 'turn-started':
        if (!id) return false
        this.#patch(id, { busy: true })
        break
      case 'turn-ended':
        if (!id) return false
        this.#patch(id, { busy: false, running: null, tokens: add(this.#session(id).tokens, event.usage) })
        break
      case 'title':
        if (!id) return false
        this.#patch(id, { title: event.title ?? null })
        break
      case 'live': {
        const live = new Map(event.sessions.map((entry) => [entry.id, entry]))
        for (const known of [...this.#sessions.keys()]) {
          if (!live.has(known)) {
            this.#sessions.delete(known)
            this.#tasks.delete(known)
          }
        }
        for (const entry of live.values()) this.#patch(entry.id, { busy: entry.busy, ...(entry.title ? { title: entry.title } : {}) })
        break
      }
      case 'task': {
        if (!id || !event.task) return false
        const tasks = this.#tasks.get(id) ?? new Map()
        tasks.set(event.task.id, event.task)
        this.#tasks.set(id, tasks)
        break
      }
      default:
        return false
    }
    const view = JSON.stringify(this.view())
    const changed = view !== this.#last
    this.#last = view
    return changed
  }

  /** The engine restarted: nothing of what was live is live any more. */
  reset() {
    this.#sessions.clear()
    this.#tasks.clear()
    this.#last = ''
  }

  /**
   * { sessions: [{ id, title, busy, model, activity, contextTokens, contextWindow, cost,
   *   costIsLowerBound, tokens, running }], tasks: [{ sessionId, ...task }] }.
   * `tokens` are provider-reported, summed over the turns finished since the Workshop opened the chat;
   * `running` is what the turn in progress has reported so far.
   */
  view() {
    const tasks = []
    for (const [sessionId, list] of this.#tasks) for (const task of list.values()) tasks.push({ sessionId, ...task })
    return { sessions: [...this.#sessions.values()], tasks }
  }
}
