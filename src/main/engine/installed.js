// Which Code Puppy is installed, read from disk WITHOUT starting it: the
// version folders `uv tool install` leaves in Code Puppy's own environment
// (`code_puppy-1.0.6.dist-info`, `pydantic_ai_pax-0.81.0.dist-info`).
import { existsSync, readdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const IS_WINDOWS = process.platform === 'win32'

/** Code Puppy's `uv tool` environment (the folder holding its own Python). Honours uv's own UV_TOOL_DIR. */
export function codePuppyToolDir(env = process.env) {
  if (env.UV_TOOL_DIR) return path.join(env.UV_TOOL_DIR, 'code-puppy')
  if (IS_WINDOWS) return path.join(env.APPDATA ?? '', 'uv', 'tools', 'code-puppy')
  const data = env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share')
  return path.join(data, 'uv', 'tools', 'code-puppy')
}

/** The site-packages folder inside that environment, or null if there is none. */
export function sitePackagesOf(toolDir) {
  if (IS_WINDOWS) {
    const folder = path.join(toolDir, 'Lib', 'site-packages')
    return existsSync(folder) ? folder : null
  }
  const lib = path.join(toolDir, 'lib')
  if (!existsSync(lib)) return null
  const python = readdirSync(lib).find((name) => /^python3\.\d+$/.test(name))
  return python ? path.join(lib, python, 'site-packages') : null
}

/** Where `uv tool install` puts the `code-puppy` command (desktop shortcuts don't always inherit PATH). Honours UV_TOOL_BIN_DIR. */
export function codePuppyCommand(home = os.homedir(), env = process.env) {
  const bin = env.UV_TOOL_BIN_DIR || path.join(home, '.local', 'bin')
  const installed = path.join(bin, IS_WINDOWS ? 'code-puppy.exe' : 'code-puppy')
  return existsSync(installed) ? installed : null
}

/**
 * The full path of `uv` (never a bare name, see system/find-program.js): its
 * installer's folders first, then each folder on PATH. null when it isn't installed.
 */
export function findUv({ env = process.env, home = os.homedir(), exists = existsSync } = {}) {
  const name = IS_WINDOWS ? 'uv.exe' : 'uv'
  const candidates = [
    path.join(home, '.local', 'bin', name),
    path.join(home, '.cargo', 'bin', name),
    ...(IS_WINDOWS && env.LOCALAPPDATA ? [path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', name)] : []),
    ...String(env.PATH ?? env.Path ?? '')
      .split(path.delimiter)
      .filter((folder) => folder && path.isAbsolute(folder))
      .map((folder) => path.join(folder, name)),
  ]
  return candidates.find((candidate) => exists(candidate)) ?? null
}

/** `{ codePuppy, pax }` versions found in `sitePackages` (null for each one missing). */
export function versionsIn(sitePackages, list = readdirSync) {
  const found = { codePuppy: null, pax: null }
  let names = []
  try {
    names = list(sitePackages)
  } catch {
    return found
  }
  for (const name of names) {
    const match = /^(code_puppy|pydantic_ai_pax)-([^-]+)\.dist-info$/i.exec(name)
    if (!match) continue
    found[match[1].toLowerCase() === 'code_puppy' ? 'codePuppy' : 'pax'] = match[2]
  }
  return found
}

/** Everything the Workshop knows about the installed Code Puppy before starting it. */
export function installedCodePuppy({ env = process.env, home = os.homedir() } = {}) {
  const toolDir = codePuppyToolDir(env)
  const sitePackages = sitePackagesOf(toolDir)
  const versions = sitePackages ? versionsIn(sitePackages) : { codePuppy: null, pax: null }
  return { command: codePuppyCommand(home, env), toolDir, sitePackages, ...versions }
}
