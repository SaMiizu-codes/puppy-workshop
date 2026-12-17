// Connecting an AI, in the real window on the real Code Puppy engine (a throwaway profile, the offline test model).
// Nothing real is touched: no real account, no network sign-in is completed, and the "key" is a made-up string.
//   - the settings gear on the home screen and in a project: AI providers, default model, projects folder, names and look;
//   - an API key: Code Puppy's own dialogs, the key typed ONLY in the secure window, then a model picked; the model is
//     READY (an account is behind it) while the starting ChatGPT model was merely listed;
//   - ChatGPT: Code Puppy's own waiting dialog, the browser link opened (a stand-in browser here), then cancelled cleanly;
//   - Claude: the guided console (not opened in a test copy: its command is recorded), the command on the clipboard;
//   - the default projects folder, and a new project made in it;
//   - the made-up key is in no Workshop file, no console, no page, no log; and the connection is still there after a restart.
//
//   npx electron-vite build && node test/e2e/providers.e2e.js
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isAlive } from '../helpers/system.js'
import { accentContrast, checkRendererHealth, codePuppyProcessesOf, launch, log, seedThrowawayProjects, shotsWith, waitUntilReady } from './harness.js'

const shot = shotsWith('providers-')
const dataDir = mkdtempSync(path.join(os.tmpdir(), 'workshop-providers-e2e-'))
const documents = path.join(dataDir, 'Documents')
mkdirSync(documents)
const folders = seedThrowawayProjects(dataDir)
const ENV = { WORKSHOP_TEST_ENGINE_MODEL: 'test', WORKSHOP_TEST_DOCUMENTS: documents }
const FAKE_KEY = `sk-ant-FAKE-NOT-A-KEY-${Date.now()}-zzzzzzzz`
const seenText = [] // everything the app printed or logged, to search at the end

let app
let page
let problems
const seen = []
let failed = false

/** Every file under `folder` (not the engine's own profile) that contains `text`. */
function filesContaining(folder, text, skip = []) {
  const hits = []
  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (skip.some((name) => full.includes(name))) continue
      if (entry.isDirectory()) visit(full)
      else if (statSync(full).size < 20_000_000) {
        try {
          if (readFileSync(full).includes(Buffer.from(text, 'utf8'))) hits.push(full)
        } catch {
          // a file in use: not a hit
        }
      }
    }
  }
  visit(folder)
  return hits
}

async function start(env = ENV) {
  ;({ app, page, problems } = await launch(dataDir, env))
  page.on('console', (message) => seenText.push(message.text()))
  app.process().stdout?.on('data', (chunk) => seenText.push(String(chunk)))
  app.process().stderr?.on('data', (chunk) => seenText.push(String(chunk)))
  await waitUntilReady(page)
  seen.push(...codePuppyProcessesOf(app))
  await app.evaluate(({ shell }) => {
    globalThis.__opened = []
    shell.openExternal = async (url) => void globalThis.__opened.push(url) // a stand-in for the browser
  })
}
const openSettings = async (testId) => {
  await page.getByTestId(testId).click()
  const dialog = page.locator('[data-testid="workshop-settings"], [data-testid="project-settings"]')
  await dialog.waitFor()
  return dialog
}
const closeSettings = async () => {
  await page.keyboard.press('Escape')
  await page.locator('[data-testid="workshop-settings"], [data-testid="project-settings"]').waitFor({ state: 'detached' })
}
const openSection = async (id) => {
  const section = page.getByTestId(`settings-${id}`)
  if (!(await section.evaluate((el) => el.open))) await section.locator('summary').click()
  return section
}

try {
  await start()
  log('== the settings gear on the home screen ==')
  await openSettings('workshop-settings-gear')
  for (const id of ['providers', 'model', 'projects-folder', 'look']) await page.getByTestId(`settings-${id}`).waitFor()
  assert.equal(await page.getByTestId('settings-providers').evaluate((el) => el.open), true, 'open at first, because nothing is connected')
  await page.getByTestId('providers-none').waitFor()
  await openSection('model')
  assert.match(await page.getByTestId('model-choice-none').innerText(), /nothing is connected/, 'the starting model is listed, but not offered as usable')
  await shot(page, '1-settings-nothing-connected')
  await openSection('look')
  for (const chip of await accentContrast(page)) assert.ok(chip.ratio >= 7, `settings: ${chip.name} chip text is readable (${chip.ratio.toFixed(1)}:1)`)

  log('== an API key: Code Puppy\u2019s dialogs, and the key only in the secure window ==')
  await page.getByTestId('providers-more').click()
  await page.getByTestId('connect-api-key').click()
  await page.getByTestId('api-key-form').waitFor()
  await page.getByTestId('key-provider-anthropic').check()
  await page.getByTestId('key-name').fill('main')
  await shot(page, '2-api-key-form')
  const secretOpening = app.waitForEvent('window')
  await page.getByTestId('key-continue').click()
  const secretPage = await secretOpening
  await secretPage.waitForLoadState('domcontentloaded')
  await secretPage.getByTestId('secret-entry').waitFor()
  assert.match(await secretPage.locator('#secret-title').innerText(), /anthropic/i)
  assert.equal(await secretPage.getByTestId('secret-input').getAttribute('type'), 'password')
  await page.getByTestId('auth-secret-open').waitFor()
  assert.equal(await page.getByTestId('auth-text').count(), 0, 'the main window has no field for it')
  await shot(page, '3-main-window-waits')
  await secretPage.screenshot({ path: path.join(process.cwd(), 'test-results', `${process.env.WORKSHOP_E2E_THEME === 'dark' ? 'dark-' : ''}providers-4-secure-window.png`) })
  await secretPage.getByTestId('secret-input').fill(FAKE_KEY)
  await secretPage.getByTestId('secret-save').click()
  await secretPage.waitForEvent('close').catch(() => {})
  assert.equal(await page.content().then((html) => html.includes(FAKE_KEY)), false, 'the main page never held it')

  log('  Code Puppy then asks which model: picked in the window')
  const filter = page.getByTestId('auth-filter')
  await filter.waitFor({ timeout: 60_000 })
  await filter.fill('haiku')
  await shot(page, '5-pick-a-model')
  await page.locator('.auth__choices .choice-row').first().click()
  await page.getByTestId('auth-outcome').waitFor({ timeout: 60_000 })
  assert.equal(await page.getByTestId('auth-outcome').getAttribute('data-ok'), 'true')
  await page.getByTestId('auth-done').click()
  await page.getByTestId('auth-dialog').waitFor({ state: 'detached' })

  const connected = page.getByTestId('providers-connected')
  await connected.waitFor()
  assert.match(await connected.innerText(), /Anthropic.*main.*signed in/s, 'the connection is listed (names only)')
  await openSection('model')
  const ready = page.locator('[data-testid="model-choice"] fieldset[data-state="ready"]')
  await ready.waitFor()
  assert.match(await ready.innerText(), /anthropic@main:/)
  assert.match(await page.getByTestId('model-current').innerText(), /anthropic@main:.*ready/)
  assert.equal(await page.locator('[data-testid="model-choice"] fieldset[data-state="needs-sign-in"]').count(), 0, 'no leftover "starting" model offered as usable')
  await shot(page, '6-connected')

  log('== ChatGPT: Code Puppy\u2019s waiting dialog, the browser link, and a clean cancel ==')
  await page.getByTestId('connect-chatgpt').click()
  await page.getByTestId('auth-waiting').waitFor({ timeout: 60_000 })
  await page.getByTestId('auth-open-link').waitFor({ timeout: 30_000 })
  const opened = await app.evaluate(() => globalThis.__opened)
  assert.equal(opened.length, 1)
  assert.match(opened[0], /^https:\/\/auth\.openai\.com\/oauth\/authorize\?/)
  await shot(page, '7-chatgpt-waiting')
  await page.getByTestId('auth-open-link').click()
  assert.equal((await app.evaluate(() => globalThis.__opened)).length, 2, 'the link opens again on request')
  await page.getByTestId('auth-cancel').click()
  await page.getByTestId('auth-outcome').waitFor()
  assert.equal(await page.getByTestId('auth-outcome').getAttribute('data-ok'), 'false')
  assert.match(await page.getByTestId('auth-outcome').innerText(), /Cancelled/)
  await page.getByTestId('auth-done').click()
  assert.doesNotMatch(await page.getByTestId('providers-connected').innerText(), /ChatGPT/, 'cancelled means nothing was connected')

  log('== Claude: the guided window (recorded here, never opened in a test) ==')
  await page.getByTestId('connect-claude').click()
  await page.getByTestId('guide-claude').waitFor()
  await page.getByTestId('guide-open-claude').click()
  await page.getByTestId('guide-steps').waitFor()
  assert.match(await page.getByTestId('guide-steps').innerText(), /\/login claude-code/)
  assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), '/login claude-code', 'the one command is on the clipboard')
  const launched = readFileSync(path.join(dataDir, 'guided-console.log'), 'utf8')
  assert.match(launched, /code-puppy/i, 'it would have opened Code Puppy')
  await shot(page, '8-claude-guided')
  await page.getByTestId('guide-cancel').click()
  await page.getByTestId('guide-open-claude').waitFor()

  log('== the default projects folder, and a project made in it ==')
  await openSection('projects-folder')
  await page.getByTestId('projects-folder-suggested').click()
  const suggested = path.join(documents, 'Biscuit\u2019s Workshop Projects')
  await page.waitForFunction((text) => document.querySelector('[data-testid="projects-folder-now"]')?.innerText.includes(text), 'Biscuit\u2019s Workshop Projects')
  assert.equal(existsSync(suggested), true)
  await shot(page, '9-projects-folder')
  await closeSettings()
  await page.getByRole('button', { name: 'Open New Project' }).click()
  const dialog = page.getByTestId('new-project-dialog')
  await dialog.waitFor()
  await dialog.getByRole('button', { name: /Start a brand-new project/ }).click()
  await dialog.getByTestId('chosen-folder').filter({ hasText: 'Biscuit\u2019s Workshop Projects' }).waitFor()
  await dialog.getByLabel('What\u2019s it called?').fill('Pie')
  await dialog.getByRole('button', { name: 'Next' }).click()
  await dialog.getByRole('button', { name: 'Yes, create it' }).click()
  await page.getByRole('button', { name: 'Open Pie' }).waitFor()
  assert.deepEqual(readdirSync(path.join(suggested, 'Pie')), [], 'made in the default folder, empty, without choosing the folder again')

  log('== inside a project: the same settings, with the permissions that were already there ==')
  await page.getByRole('button', { name: 'Open Bakery' }).click()
  await page.getByRole('heading', { name: 'Bakery' }).waitFor()
  await page.getByTestId('chat-model').waitFor()
  await page.waitForFunction(() => document.querySelector('[data-testid="chat-model"] optgroup'), null, { timeout: 30_000 })
  const groups = await page.getByTestId('chat-model').locator('optgroup').evaluateAll((els) => els.map((el) => `${el.label}: ${el.innerText}`))
  assert.match(groups.join('\n'), /Ready to use: [\s\S]*anthropic@main:/, 'the model list says which models are really ready')
  await openSettings('project-settings-gear')
  await page.getByTestId('permission-chip').waitFor()
  for (const id of ['providers', 'model', 'projects-folder', 'look']) await page.getByTestId(`settings-${id}`).waitFor()
  await shot(page, '10-project-settings')
  await closeSettings()
  checkRendererHealth(problems)

  log('== after a restart: still connected, nothing asked again ==')
  await app.close()
  await start()
  await openSettings('workshop-settings-gear')
  await openSection('providers')
  assert.match(await page.getByTestId('providers-connected').innerText(), /Anthropic/)
  await closeSettings()
  checkRendererHealth(problems)

  log('== the made-up key is nowhere it should not be ==')
  const where = filesContaining(dataDir, FAKE_KEY, [`${path.sep}engine-profile${path.sep}`, `${path.sep}Code Cache${path.sep}`, `${path.sep}Cache${path.sep}`])
  assert.deepEqual(where, [], 'in no Workshop file')
  const insideEngine = filesContaining(path.join(dataDir, 'engine-profile'), FAKE_KEY)
  log(`  Code Puppy's own store holds it in plain text: ${insideEngine.length ? 'YES (its fallback, no OS keyring): ' + insideEngine.map((f) => path.basename(f)).join(', ') : 'no (encrypted)'}`)
  assert.equal(seenText.join('\n').includes(FAKE_KEY), false, 'in no console line, no output of the app')
  assert.equal(JSON.stringify(problems).includes(FAKE_KEY), false)
  log('PASS: providers, secure entry, projects folder')
} catch (error) {
  failed = true
  console.error('FAIL:', error?.stack ?? error)
  if (page) await shot(page, 'failure').catch(() => {})
} finally {
  await app?.close().catch(() => {})
  await new Promise((resolve) => setTimeout(resolve, 2000))
  const left = seen.filter((p) => isAlive(p.pid))
  log(`  engine processes seen: ${seen.length}, still there after closing: ${left.length}`)
  if (left.length) failed = true
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
process.exit(failed ? 1 : 0)
