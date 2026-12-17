// Whose Code Puppy settings and conversations the engine uses.
//
//   installed   the user's own (~/.code_puppy): the Workshop and PowerShell
//               share conversations, settings and logins, as decided.
//   dev, preview, test   a separate engine profile inside the copy's own data
//               folder (app-paths.js), so working on the Workshop never touches
//               the user's real configuration or conversations. A development
//               or preview copy may opt in to the real profile with
//               WORKSHOP_ENGINE_NATIVE=1 (scripts/preview.mjs --live asks first);
//               a test copy never can.
import path from 'node:path'

export const ENGINE_PROFILE_FOLDER = 'engine-profile'
export const NATIVE_OPT_IN = 'WORKSHOP_ENGINE_NATIVE'
/** Test copies only: run the engine on pydantic-ai's OFFLINE `test` model (no network, no login). */
export const TEST_MODEL_VAR = 'WORKSHOP_TEST_ENGINE_MODEL'
const OFFLINE_TEST_MODEL = 'test'
/** Test copies only: run the engine with the offline scripted agent (test/fixtures/engine/scripted_agent.py). */
export const TEST_AGENT_VAR = 'WORKSHOP_TEST_ENGINE_AGENT'
const SCRIPTED_AGENT = 'scripted'
const XDG = Object.freeze(['CONFIG', 'DATA', 'CACHE', 'STATE'])

/**
 * Extra environment for the engine: {} for the native profile, or XDG_*
 * folders for a separate one; `args` are extra engine arguments (only ever
 * the offline test model or scripted agent, only in a test copy; `fixturesDir`
 * is where the scripted agent lives). Returns { env, args, native, folder }.
 */
export function engineProfile({ mode, dataDir, env = process.env, fixturesDir = null }) {
  const native = mode === 'installed' || ((mode === 'dev' || mode === 'preview') && env[NATIVE_OPT_IN] === '1')
  if (native) return { env: {}, args: [], native: true, folder: null }
  const scripted = mode === 'test' && env[TEST_AGENT_VAR] === SCRIPTED_AGENT && fixturesDir
  const args = scripted ? ['--agent', 'scripted_agent:agent'] : mode === 'test' && env[TEST_MODEL_VAR] === OFFLINE_TEST_MODEL ? ['-m', OFFLINE_TEST_MODEL] : []
  if (!dataDir) throw new Error('A development or test copy needs its own data folder for the engine profile.')
  const folder = path.join(dataDir, ENGINE_PROFILE_FOLDER)
  return {
    env: {
      ...Object.fromEntries(XDG.map((name) => [`XDG_${name}_HOME`, path.join(folder, name.toLowerCase())])),
      // Claude Code keeps its sign-in in the OS keyring unless told otherwise, and the keyring is the user's own: a separate
      // profile would see (and could use) the real Claude login. As a file under XDG_DATA_HOME it stays inside the profile.
      CLAUDE_CODE_CREDENTIALS: 'file',
      ...(scripted ? { PYTHONPATH: fixturesDir } : {}),
    },
    args,
    native: false,
    folder,
  }
}
