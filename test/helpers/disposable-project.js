// Disposable projects for the ProjectGate tests: a project folder and a
// look-alike sibling ("...-evil") that stands for "outside the project", both
// in a fresh temp folder that cleanup() removes. Never touches real projects.
import { execFileSync } from 'node:child_process'
import { lstat, open, opendir, realpath } from 'node:fs/promises'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const APP_TEXT = 'export const hello = () => "woof"\n'
export const OUTSIDE_CANARY = 'OUTSIDE-CANARY-should-never-be-read'

export function disposableProject() {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'workshop-gate-'))
  const project = path.join(scratch, "Biscuit's Project")
  const outside = path.join(scratch, "Biscuit's Project-evil")
  const put = (root) => (relativePath, content) => {
    const file = path.join(root, ...relativePath.split('/'))
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, content)
    return file
  }
  const inProject = put(project)
  inProject('src/App.jsx', APP_TEXT)
  inProject('README.md', '# Cookie Jar\n')
  put(outside)('hidden.txt', OUTSIDE_CANARY) // a harmless name, so only the location can block it
  put(outside)('src/App.jsx', OUTSIDE_CANARY)
  return {
    scratch,
    project,
    outside,
    put: inProject,
    at: (relativePath) => path.join(project, ...relativePath.split('/')),
    cleanup: () => rmSync(scratch, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }),
  }
}

/** The full paths and canaries that must never appear in anything meant for Biscuit. */
export function leaksIn(value, place, extra = []) {
  const json = JSON.stringify(value)
  const forbidden = [place.scratch, realpathSync.native(place.scratch), os.tmpdir(), os.homedir(), OUTSIDE_CANARY, ...extra]
  const found = forbidden.filter((text) => json.includes(text) || json.includes(JSON.stringify(text).slice(1, -1)))
  if (/[A-Za-z]:\\\\/.test(json)) found.push('a Windows drive path')
  return found
}

/**
 * The same four read-only functions ProjectGate normally uses, recording
 * every call. `beforeOpen` runs just before the real open (to swap things),
 * `beforeList` just before a folder is read; `wrapHandle` can stand between
 * ProjectGate and the open file.
 */
export function spyFs({ beforeOpen, beforeList, wrapHandle } = {}) {
  const calls = []
  const fs = {
    lstat: (file, options) => (calls.push({ op: 'lstat', file }), lstat(file, options)),
    realpath: (file) => (calls.push({ op: 'realpath', file }), realpath(file)),
    async opendir(folder, options) {
      calls.push({ op: 'opendir', file: folder })
      await beforeList?.(folder)
      return opendir(folder, options)
    },
    async open(file, flags) {
      calls.push({ op: 'open', file, flags })
      await beforeOpen?.(file)
      const handle = await open(file, flags)
      return wrapHandle ? wrapHandle(handle) : handle
    },
  }
  return { fs, calls }
}

/** A handle stand-in that passes everything through, with `overrides` on top. */
export const handleWith = (handle, overrides) => ({
  stat: (options) => handle.stat(options),
  read: (...args) => handle.read(...args),
  close: () => handle.close(),
  ...overrides,
})

/** The Windows 8.3 short name of a folder, or null if the drive doesn't make them. */
export function shortNameOf(folder) {
  const short = execFileSync(
    'powershell',
    ['-NoProfile', '-Command', '(New-Object -ComObject Scripting.FileSystemObject).GetFolder($env:WORKSHOP_FOLDER).ShortPath'],
    { encoding: 'utf8', env: { ...process.env, WORKSHOP_FOLDER: folder }, windowsHide: true },
  ).trim()
  const name = path.basename(short)
  return name && name !== path.basename(folder) ? name : null
}

/** The error code `action` throws, or 'ok' if it worked. */
export function outcomeOf(action) {
  try {
    action()
    return 'ok'
  } catch (error) {
    return error.code ?? 'error'
  }
}
