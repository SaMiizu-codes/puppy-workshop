// Plugins Code Puppy ships switched on that stop every chat from answering.
// Each repair is Code Puppy's own `/plugins disable NAME`: the same thing
// typing it in PowerShell would do, saved in Code Puppy's own settings.
//
// `agents` (Code Puppy 1.0.6, a fresh profile): it and the built-in `coder`
// plugin both add a `sub_agents` capability that disagree, so every run ends
// on the spot without an answer or a reason.

const REPAIRS = Object.freeze([
  {
    plugin: 'agents',
    command: '/plugins disable agents',
    note: 'Code Puppy\u2019s \u201cagents\u201d plugin was switched on, which stops every chat from answering in this version. The Workshop switched it off (/plugins enable agents undoes it).',
  },
])

/**
 * Switch off every listed plugin that is on. `engine`: an Engine (engine.js).
 * Resolves to what was done in plain words ('' when all was fine). Never
 * throws: a failed repair must not stop the Workshop, and a chat that still
 * cannot answer says so itself (silent-end.js).
 */
export async function repairPlugins(engine) {
  try {
    const installed = await engine.plugins()
    const broken = REPAIRS.filter((repair) => installed.some((plugin) => plugin.name === repair.plugin && plugin.status === 'on'))
    if (!broken.length) return ''
    const id = await engine.defaultSessionId()
    const notes = []
    for (const repair of broken) {
      const { notice } = await engine.command(id, repair.command)
      if (notice?.level !== 'error') notes.push(repair.note)
    }
    return notes.join(' ')
  } catch {
    return ''
  }
}
