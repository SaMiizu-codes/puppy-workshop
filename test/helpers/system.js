// Shared helpers for the live tests: process trees, a read-only look at the
// terminal's saved ACP chats, and what Code Puppy itself makes of its settings.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ACP_AUTOSAVES = path.join(os.homedir(), '.code_puppy', 'autosaves', 'acp')
export const CODE_PUPPY_PYTHON = path.join(process.env.APPDATA ?? '', 'uv', 'tools', 'code-puppy', 'Scripts', 'python.exe')

/** The terminal's puppy.cfg, as a fingerprint (never printed or copied). */
export const TERMINAL_CONFIG = path.join(os.homedir(), '.code_puppy', 'puppy.cfg')
export const fingerprintFile = (file) => (existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : 'absent')

/**
 * A folder's names, sizes and modified times (contents are never read), to
 * prove it didn't change. 'absent' if it doesn't exist.
 */
export function treeFingerprint(folder) {
  if (!existsSync(folder)) return 'absent'
  const entries = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      let stats
      try {
        stats = statSync(full)
      } catch {
        continue // a file that vanished mid-walk (Chromium caches)
      }
      entries.push(`${path.relative(folder, full)}|${entry.isDirectory() ? 'd' : stats.size}|${stats.mtimeMs}`)
      if (entry.isDirectory()) walk(full)
    }
  }
  walk(folder)
  return entries.sort().join('\n')
}

/**
 * Ask Code Puppy's OWN code, run with `extraEnv` on top of ours (exactly how
 * the Workshop starts it), which settings file it reads and what it decides.
 * Read-only: only imports its config module and calls getters.
 */
export function codePuppySettingsSeenWith(extraEnv) {
  const script = [
    'import json',
    'from code_puppy import config as c',
    'from code_puppy.plugins.config import get_disabled_plugins',
    'print(json.dumps({"configFile": c.CONFIG_FILE, "yolo": c.get_yolo_mode(),',
    '  "universalConstructor": c.get_universal_constructor_enabled(), "model": c.get_value("model"),',
    '  "mcpServersOff": c.get_truthy_bool_value("disable_mcp_servers", False),',
    '  "toolOutputLimit": c.get_tool_output_limit_chars(),',
    '  "guardsOff": c.get_disable_dangerous_command_guard(),',
    '  "guardAllowList": sorted(c.get_dangerous_command_guard_allowlist()),',
    '  "disabledPlugins": sorted(get_disabled_plugins())}))',
  ].join('\n')
  const output = execFileSync(CODE_PUPPY_PYTHON, ['-c', script], {
    env: { ...process.env, ...extraEnv },
    encoding: 'utf8',
    windowsHide: true,
  })
  return JSON.parse(output.trim().split(/\r?\n/).at(-1))
}

/**
 * Ask Code Puppy's OWN code, run with `extraEnv` on top of ours, which folders
 * it would use: settings, logins + models (data), saved chats (cache), state,
 * where ACP chats are saved, the Claude login file, and whether the chosen
 * model is one it knows. Read-only: imports and getters only (the login
 * path getter just makes sure the data folder exists, which it already does).
 */
export function codePuppyFoldersSeenWith(extraEnv) {
  const script = [
    'import json',
    'from code_puppy import config as c',
    'from code_puppy.model_factory import ModelFactory',
    'from code_puppy_core_plugins.acp import persistence',
    'from code_puppy_core_plugins.claude_code_oauth.config import get_token_storage_path',
    'models = ModelFactory.load_config()',
    'print(json.dumps({"config": c.CONFIG_DIR, "data": c.DATA_DIR, "cache": c.CACHE_DIR, "state": c.STATE_DIR,',
    '  "chats": str(persistence._base_dir()), "claudeLogin": str(get_token_storage_path()),',
    '  "models": sorted(models), "modelKnown": c.get_global_model_name() in models}))',
  ].join('\n')
  const output = execFileSync(CODE_PUPPY_PYTHON, ['-c', script], {
    env: { ...process.env, ...extraEnv, PYTHONIOENCODING: 'utf-8' },
    encoding: 'utf8',
    windowsHide: true,
  })
  return JSON.parse(output.trim().split(/\r?\n/).at(-1))
}

/**
 * Run `check` (sync or async) while the current Windows user is denied
 * listing `folder` (a throwaway test folder), then always lift the denial.
 */
export async function withUnlistableFolder(folder, check) {
  const user = process.env.USERNAME
  execFileSync('icacls', [folder, '/deny', `${user}:(RD)`], { stdio: 'ignore', windowsHide: true })
  try {
    return await check()
  } finally {
    execFileSync('icacls', [folder, '/remove:d', user], { stdio: 'ignore', windowsHide: true })
  }
}

/** Every process below `rootPid` (any depth), as [{ pid, name }]. */
export function descendantsOf(rootPid) {
  const csv = execFileSync(
    'powershell',
    ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId),$($_.ParentProcessId),$($_.Name)" }'],
    { encoding: 'utf8' },
  )
  const childrenOf = new Map()
  for (const line of csv.split(/\r?\n/).filter(Boolean)) {
    const [pid, parent, name] = line.split(',')
    if (!childrenOf.has(Number(parent))) childrenOf.set(Number(parent), [])
    childrenOf.get(Number(parent)).push({ pid: Number(pid), name })
  }
  const found = []
  const queue = [rootPid]
  while (queue.length) {
    for (const child of childrenOf.get(queue.shift()) ?? []) {
      if (child.pid === rootPid || found.some((p) => p.pid === child.pid)) continue
      found.push(child)
      queue.push(child.pid)
    }
  }
  return found
}

export function isAlive(pid) {
  return execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/NH'], { encoding: 'utf8' }).includes(String(pid))
}

/**
 * File names in the terminal's ~/.code_puppy/autosaves/acp. Only LISTED:
 * the Workshop (and so every test) saves its chats in its own data folder,
 * so tests check this stays unchanged and never delete anything here.
 */
export function listAcpAutosaves() {
  return existsSync(ACP_AUTOSAVES) ? new Set(readdirSync(ACP_AUTOSAVES)) : new Set()
}
