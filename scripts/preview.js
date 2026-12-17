// Launches a development PREVIEW of the Workshop for review, next to (never
// instead of) the installed one:
//
//   npm run preview             safe: the preview's own copy of the personal data
//                               (projects, look, names, chats index, thoughts, old
//                               chats) and its OWN Code Puppy profile. No logins, no
//                               real conversations; nothing the installed Workshop or
//                               PowerShell uses is touched.
//   npm run preview:live        the same copy, but the real Code Puppy profile: your
//                               sign-ins, settings and chats, shared with PowerShell.
//                               Asks you to type "live" first: messages sent are real.
//
// `npm run preview:new`  a BRAND-NEW install (its own empty data folder, own Code Puppy profile): the whole welcome, step
// by step, as a first-time user sees it. Add --reset to start it over from nothing.
//
// Options: --reseed (copy the personal data again, replacing the preview's copy),
// --no-build (use the last build), --from NAME (another folder in %APPDATA%).
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import electron from 'electron'
import { PREVIEW_FOLDER_NAME, PREVIEW_NEW_FOLDER_NAME, PREVIEW_NEW_VAR, PREVIEW_VAR, PRODUCT_NAME } from '../src/main/app-paths.js'
import { NATIVE_OPT_IN } from '../src/main/engine/profile.js'
import { seedPreview } from './preview-seed.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback)

const LIVE_WARNING = `
LIVE preview: this copy of the Workshop will use your REAL Code Puppy profile
(~/.code_puppy): your Claude / ChatGPT sign-ins, settings and saved chats, the
same as PowerShell. That means:
  - every message you send is a real request and uses your real allowance;
  - chats made here appear in PowerShell (pup --resume), and the other way round;
  - Code Puppy may change files in your real projects, under your own
    permission mode (see /permissions), exactly as it does in PowerShell.
Nothing is signed in, out or changed by starting it. Sign-ins are only ever
changed by you, in PowerShell or in the window, when you choose to.
`

/** Code Puppy's sign-in files: { name: short hash }. Names and hashes only, never contents. */
function signInFingerprint() {
  const folder = path.join(os.homedir(), '.code_puppy')
  if (!existsSync(folder)) return {}
  return Object.fromEntries(
    readdirSync(folder)
      .filter((name) => /oauth|credential|api[_-]?key/i.test(name) && !name.endsWith('.lock'))
      .sort()
      .map((name) => [name, createHash('sha256').update(readFileSync(path.join(folder, name))).digest('hex').slice(0, 12)]),
  )
}
const showFingerprint = (title, prints) => {
  const rows = Object.entries(prints).map(([name, hash]) => `  ${name}  ${hash}`)
  console.log([title, ...(rows.length ? rows : ['  (none found)'])].join('\n'))
}

async function confirmLive() {
  if (!process.stdin.isTTY) throw new Error('--live needs you at the keyboard: run it from a PowerShell window.')
  console.log(LIVE_WARNING)
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question('Type "live" to continue, anything else to stop: ')
  rl.close()
  if (answer.trim().toLowerCase() !== 'live') throw new Error('Stopped. Nothing was started.')
}

async function main() {
  const live = flag('live')
  if (live) await confirmLive()
  const appData = process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming')
  const from = path.join(appData, option('from', PRODUCT_NAME))
  const to = path.join(appData, PREVIEW_FOLDER_NAME)
  const brandNew = flag('new')
  if (brandNew) {
    const empty = path.join(appData, PREVIEW_NEW_FOLDER_NAME)
    if (flag('reset')) rmSync(empty, { recursive: true, force: true }) // only ever this one folder, by its fixed name
    console.log(`Brand-new install data: ${empty} (nothing copied from anywhere)`)
  } else {
    const seeded = seedPreview({ from, to, previewName: PREVIEW_FOLDER_NAME, reseed: flag('reseed') })
    console.log(`Preview data: ${to}`)
    console.log(`  copied from ${from}: ${seeded.copied.join(', ') || 'nothing new'}`)
    if (seeded.kept.length) console.log(`  kept (already in the preview; --reseed replaces them): ${seeded.kept.join(', ')}`)
    console.log("  the installed Workshop's folder was only read, and checked unchanged.")
  }
  if (!flag('no-build')) execFileSync(process.execPath, [path.join(ROOT, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js'), 'build'], { cwd: ROOT, stdio: 'inherit' })
  const env = { ...process.env, [PREVIEW_VAR]: '1' }
  if (brandNew) env[PREVIEW_NEW_VAR] = '1'
  else delete env[PREVIEW_NEW_VAR]
  delete env.ELECTRON_RUN_AS_NODE
  delete env.WORKSHOP_DATA_DIR
  if (live) env[NATIVE_OPT_IN] = '1'
  else delete env[NATIVE_OPT_IN]
  const signInsBefore = live ? signInFingerprint() : null
  if (live) showFingerprint('Sign-in files before (names and short hashes only):', signInsBefore)
  console.log(live ? 'Starting the LIVE preview (your real Code Puppy profile)...' : 'Starting the safe preview (its own Code Puppy profile)...')
  const child = spawn(electron, [ROOT], { cwd: ROOT, env, stdio: 'inherit' })
  child.on('exit', (code) => {
    if (live) {
      const after = signInFingerprint()
      showFingerprint('Sign-in files after:', after)
      const same = JSON.stringify(after) === JSON.stringify(signInsBefore)
      console.log(same ? 'Sign-in files are unchanged.' : 'Sign-in files changed. Code Puppy refreshing its own token does that; the Workshop never writes them.')
    }
    process.exit(code ?? 0)
  })
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
