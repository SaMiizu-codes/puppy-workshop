// Shared by the e2e runs: start the real Electron app, wait for Biscuit,
// screenshots, and renderer health.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'
import { checkTestDataDir, DEV_FOLDER_NAME, PRODUCT_NAME, TEST_DATA_VAR } from '../../src/main/app-paths.js'
import { DEFAULT_PROJECTS } from '../helpers/default-projects.js'
import { descendantsOf } from '../helpers/system.js'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const SHOTS = path.join(ROOT, 'test-results')

export const log = (message) => console.log(message)

/**
 * WORKSHOP_E2E_THEME=dark runs everything in the dark Workshop: each throwaway
 * data folder starts dark (unless a test already chose), and screenshots get
 * a "dark-" prefix, so both looks can be compared side by side.
 */
export const RUN_THEME = process.env.WORKSHOP_E2E_THEME === 'dark' ? 'dark' : 'light'

function seedRunTheme(dataDir) {
  const file = path.join(dataDir, 'appearance.json')
  if (RUN_THEME === 'light' || existsSync(file)) return
  mkdirSync(dataDir, { recursive: true })
  writeFileSync(file, JSON.stringify({ theme: RUN_THEME }))
}

/**
 * Every test copy has the same neutral profile (so no test depends on which
 * Workshop is being built): a Workshop that belongs to Alex, whose puppy is
 * Biscuit. A `fresh` launch (a brand-new install) is left without one.
 */
export const TEST_PROFILE = Object.freeze({ workshopName: 'Biscuit\u2019s Workshop', puppyName: 'Biscuit', ownerName: 'Alex', accent: 'periwinkle', firstLaunchDone: true })
function seedTestProfile(dataDir) {
  const file = path.join(dataDir, 'profile.json')
  if (existsSync(file)) return
  mkdirSync(dataDir, { recursive: true })
  writeFileSync(file, JSON.stringify(TEST_PROFILE))
}

/**
 * The built-in projects (Bakery, Garden) point at Alex's REAL folders,
 * and Biscuit works in a project's folder. So a test shelf has the same projects
 * (names, looks) but each in a throwaway folder inside the test's own data
 * folder: no test ever puts Code Puppy into a real project. (A test copy of
 * the app starts with an EMPTY shelf by itself, see main/index.js.)
 * Returns { [project id]: its throwaway folder }.
 */
export function seedThrowawayProjects(dataDir) {
  mkdirSync(dataDir, { recursive: true })
  const folders = {}
  const projects = DEFAULT_PROJECTS.map((project) => {
    const folder = path.join(dataDir, 'projects', project.name)
    mkdirSync(folder, { recursive: true })
    folders[project.id] = folder
    return { ...project, path: folder }
  })
  writeFileSync(path.join(dataDir, 'projects.json'), JSON.stringify({ version: 1, projects }))
  return folders
}

/** Screenshot taker; `prefix` keeps different runs' screenshots apart. */
export const shotsWith = (prefix = '') => (page, name) =>
  page.screenshot({ path: path.join(SHOTS, `${RUN_THEME === 'dark' ? 'dark-' : ''}${prefix}${name}.png`) })

/**
 * Start the app on a (throwaway) app-data folder and collect any renderer
 * errors. `env` adds to ours (e.g. the offline test model). `fresh`: leave
 * the data folder exactly as it is (no theme seed), for a truly new install.
 */
export async function launch(dataDir, env = {}, { fresh = false } = {}) {
  // Belt and braces (the app checks too): tests only ever run on a disposable
  // %TEMP%\workshop-* folder, never Alex's installed or development data.
  const appData = process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming')
  checkTestDataDir(dataDir, {
    tempDir: os.tmpdir(),
    protectedDirs: [path.join(appData, PRODUCT_NAME), path.join(appData, DEV_FOLDER_NAME)],
  })
  if (!fresh) {
    seedRunTheme(dataDir)
    seedTestProfile(dataDir)
  }
  const fullEnv = { ...process.env, ...env, [TEST_DATA_VAR]: dataDir }
  const app = await electron.launch({ args: ['.'], cwd: ROOT, env: fullEnv })
  const page = await app.firstWindow()
  const problems = []
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
  page.on('pageerror', (error) => problems.push(error.message))
  return { app, page, problems }
}

export async function waitUntilReady(page) {
  const t0 = Date.now()
  await page.getByTestId('status').filter({ hasText: 'Ready to help' }).waitFor({ timeout: 120_000 })
  log(`  ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
}

/** The real Code Puppy processes under the app, for the "nothing left running" check. */
export const codePuppyProcessesOf = (app) => descendantsOf(app.process().pid).filter((p) => /code-puppy|python/i.test(p.name))

/** The four accent chips (welcome or settings): each chip's real text colour against its real background, as a contrast ratio. */
export function accentContrast(page) {
  return page.evaluate(() => {
    const parse = (value) => value.match(/[\d.]+/g).slice(0, 3).map(Number)
    const lum = ([r, g, b]) => 0.2126 * ((r / 255) <= 0.03928 ? r / 255 / 12.92 : (((r / 255) + 0.055) / 1.055) ** 2.4) + 0.7152 * ((g / 255) <= 0.03928 ? g / 255 / 12.92 : (((g / 255) + 0.055) / 1.055) ** 2.4) + 0.0722 * ((b / 255) <= 0.03928 ? b / 255 / 12.92 : (((b / 255) + 0.055) / 1.055) ** 2.4)
    return [...document.querySelectorAll('.first-launch__accent')].map((chip) => {
      const style = getComputedStyle(chip)
      const [hi, lo] = [lum(parse(style.color)), lum(parse(style.backgroundColor))].sort((a, b) => b - a)
      return { name: chip.textContent.trim(), ratio: (hi + 0.05) / (lo + 0.05) }
    })
  })
}

export function checkRendererHealth(problems) {
  log('== renderer health ==')
  log(`  console/page errors: ${problems.length ? problems.join(' | ') : 'none'}`)
  assert.deepEqual(problems, [])
}
