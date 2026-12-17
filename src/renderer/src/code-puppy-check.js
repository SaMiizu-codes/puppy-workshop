// What the first-launch welcome says about Code Puppy itself, from what the
// Workshop already knows (its connection): is it installed, running, compatible?
// Whether an AI is connected is a separate question (shared/providers.js): a new
// Code Puppy LISTS a model even when nobody is signed in, so a model count says
// nothing about that. Pure, so it's easy to test.

export const INSTALL_COMMANDS = Object.freeze(['winget install --id=astral-sh.uv -e', 'uv tool install code-puppy'])

/**
 * { tone: 'ok' | 'warn' | 'bad' | 'wait', headline, lines: [], commands: [] }.
 * `connection`: the Workshop's connection to Code Puppy.
 */
export function codePuppyReport(connection) {
  const status = connection?.status
  const version = connection?.codePuppyVersion ? ` ${connection.codePuppyVersion}` : ''
  if (status === 'blocked' && connection.block?.kind === 'missing') {
    return { tone: 'bad', headline: 'Code Puppy isn\u2019t installed yet.', lines: ['Install it once in PowerShell, then press Check again:'], commands: INSTALL_COMMANDS }
  }
  if (status === 'blocked') {
    return { tone: 'bad', headline: 'This Code Puppy can\u2019t be used by the Workshop yet.', lines: connection.block?.problems ?? [], commands: [] }
  }
  if (status === 'error') return { tone: 'bad', headline: 'Code Puppy didn\u2019t start.', lines: connection.detail ? [connection.detail] : [], commands: [] }
  if (status === 'ready' || status === 'busy') {
    return { tone: 'ok', headline: `Code Puppy${version} is installed and running.`, lines: connection.versionNotice ? [connection.versionNotice] : [], commands: [] }
  }
  return { tone: 'wait', headline: 'Looking for Code Puppy\u2026', lines: [], commands: [] }
}
