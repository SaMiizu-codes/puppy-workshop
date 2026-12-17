// First launch, in the real window on the real Code Puppy engine (offline `test` model), in throwaway test copies:
//   1. a brand-new copy walks the whole welcome: names, look, Code Puppy, the projects folder, an AI (skipped here:
//      nothing is connected, and the window says so instead of pretending the starting model is usable), and the end;
//      the names reach Code Puppy's own personality setting (in the copy's throwaway engine profile), the Workshop's
//      name and accent and the projects folder are kept, also after a restart;
//   2. when this build has a profile for installs that already have data, such a copy opens straight into it with
//      nothing asked, and the new options are in its settings.
//
//   npx electron-vite build && node test/e2e/first-launch.e2e.js
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { FLAVOUR } from '../../src/main/flavour.js'
import { isAlive } from '../helpers/system.js'
import { accentContrast, checkRendererHealth, codePuppyProcessesOf, launch, log, RUN_THEME, seedThrowawayProjects, shotsWith, waitUntilReady } from './harness.js'

const shot = shotsWith('first-launch-')
const fresh = mkdtempSync(path.join(os.tmpdir(), 'workshop-first-e2e-'))
const existing = mkdtempSync(path.join(os.tmpdir(), 'workshop-existing-e2e-'))
const documents = path.join(fresh, 'Documents')
mkdirSync(documents)
const ENV = { WORKSHOP_TEST_ENGINE_MODEL: 'test', WORKSHOP_TEST_DOCUMENTS: documents }
seedThrowawayProjects(existing)

/** Every file in the copy's throwaway engine profile that mentions `text` (Code Puppy's own settings). */
const profileFilesWith = (dataDir, text) => {
  const folder = path.join(dataDir, 'engine-profile', 'config')
  if (!existsSync(folder)) return []
  return readdirSync(folder, { recursive: true })
    .map((name) => path.join(folder, name))
    .filter((file) => {
      try {
        return readFileSync(file).includes(Buffer.from(text, 'utf8'))
      } catch {
        return false
      }
    })
}

let app
let page
let problems
const seen = []
let failed = false
try {
  log('== a brand-new Workshop: the welcome ==')
  ;({ app, page, problems } = await launch(fresh, ENV, { fresh: true })) // nothing in the data folder at all
  await waitUntilReady(page)
  seen.push(...codePuppyProcessesOf(app))
  const welcome = page.getByTestId('first-launch')
  await welcome.waitFor()
  assert.equal(await page.getByTestId('brand').first().innerText(), 'Puppy Workshop', 'neutral until set up')
  assert.match(await page.getByTestId('welcome-progress').innerText(), /Step 1 of 6/, 'six steps while nothing is connected (the model step only appears once an AI is)')

  log('  step 1: names')
  await page.getByTestId('welcome-puppyName').fill('Biscuit')
  await page.getByTestId('welcome-ownerName').fill('Ana')
  await page.getByTestId('welcome-workshopName').fill('Biscuit\u2019s Bench')
  await shot(page, '1-names')
  await page.getByTestId('welcome-next').click()

  log('  step 2: look')
  await page.getByTestId('welcome-accent-mint').check()
  assert.equal(await page.evaluate(() => document.documentElement.dataset.accent), 'mint', 'the accent shows straight away')
  if (RUN_THEME === 'dark') {
    await welcome.getByRole('button', { name: /dark/i }).click() // the welcome's own light/dark switch
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  }
  const chips = await accentContrast(page)
  assert.deepEqual(chips.map((c) => c.name), ['Periwinkle', 'Mint', 'Rose', 'Peach'])
  for (const chip of chips) assert.ok(chip.ratio >= 7, `${chip.name} chip text is readable (${chip.ratio.toFixed(1)}:1) in the ${RUN_THEME} theme`)
  log(`  accent chip contrast (${RUN_THEME}): ${chips.map((c) => `${c.name} ${c.ratio.toFixed(1)}:1`).join(', ')}`)
  await shot(page, '2-look')
  await page.getByTestId('welcome-next').click()

  log('  step 3: Code Puppy (installed, running, compatible; and not a word about models)')
  const check = page.getByTestId('welcome-code-puppy')
  await check.waitFor()
  assert.match(await check.innerText(), /installed and running/)
  assert.equal(await check.getAttribute('data-tone'), 'ok')
  assert.doesNotMatch(await check.innerText(), /model/i)
  await shot(page, '3-code-puppy')
  await page.getByTestId('welcome-next').click()

  log('  step 4: where new projects go (the suggested folder is named after this Workshop, and made on the spot)')
  await page.getByTestId('welcome-project').waitFor()
  assert.match(await page.getByTestId('projects-folder-now').innerText(), /No folder chosen yet/)
  const expected = path.join(documents, 'Biscuit\u2019s Bench Projects')
  assert.equal(existsSync(expected), false, 'nothing is made until she says so')
  await page.getByTestId('projects-folder-suggested').click()
  await page.waitForFunction((text) => document.querySelector('[data-testid="projects-folder-now"]')?.innerText.includes(text), 'Biscuit\u2019s Bench Projects')
  assert.equal(existsSync(expected), true, 'the suggested folder was made, empty')
  assert.deepEqual(readdirSync(expected), [])
  await shot(page, '4-folder')
  await page.getByTestId('welcome-next').click()

  log('  step 5: an AI: nothing connected, the cards are progressive, and skipping is fine')
  const ai = page.getByTestId('welcome-sign-in')
  await ai.waitFor()
  await page.getByTestId('providers-none').waitFor()
  for (const id of ['chatgpt', 'claude']) assert.equal(await page.getByTestId(`connect-${id}`).count(), 1, `${id} is up front`)
  for (const id of ['copilot', 'api-key', 'openrouter', 'vllm']) assert.equal(await page.getByTestId(`connect-${id}`).count(), 0, `${id} waits behind "More ways"`)
  await page.getByTestId('providers-more').click()
  for (const id of ['copilot', 'api-key', 'openrouter', 'vllm']) assert.equal(await page.getByTestId(`connect-${id}`).count(), 1, `${id} is there now`)
  await shot(page, '5-ai')
  assert.equal((await page.getByTestId('welcome-next').innerText()).trim(), 'Skip for now')
  await page.getByTestId('welcome-next').click()

  log('  step 6: done (no model step, because nothing is connected)')
  await page.getByTestId('welcome-done-step').waitFor()
  const summary = await page.getByTestId('welcome-summary').innerText()
  assert.match(summary, /Biscuit\u2019s Bench/)
  assert.match(summary, /Biscuit Projects|Bench Projects/)
  assert.match(summary, /No AI connected yet/)
  assert.doesNotMatch(summary, /Model:/)
  await shot(page, '6-done')
  await page.getByTestId('welcome-done').click()
  await welcome.waitFor({ state: 'detached', timeout: 30_000 })
  assert.equal(await page.getByTestId('brand').first().innerText(), 'Biscuit\u2019s Bench')
  assert.equal(await page.getByTestId('welcome-title').innerText(), 'Welcome back, Ana!')
  const told = profileFilesWith(fresh, 'Biscuit')
  log(`  Code Puppy\u2019s own settings mention the puppy\u2019s name in: ${told.map((file) => path.basename(file)).join(', ') || 'nothing'}`)
  assert.ok(told.length > 0, 'the names reached Code Puppy (its throwaway profile)')
  await shot(page, '7-home')

  log('== after a restart: no welcome, the names, the accent and the projects folder stay ==')
  await app.close()
  ;({ app, page, problems } = await launch(fresh, ENV))
  await waitUntilReady(page)
  seen.push(...codePuppyProcessesOf(app))
  assert.equal(await page.getByTestId('first-launch').count(), 0)
  assert.equal(await page.getByTestId('brand').first().innerText(), 'Biscuit\u2019s Bench')
  assert.equal(await page.evaluate(() => document.documentElement.dataset.accent), 'mint')
  if (RUN_THEME === 'dark') assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'the dark look chosen in the welcome stays')
  assert.equal(JSON.parse(readFileSync(path.join(fresh, 'profile.json'), 'utf8')).projectsFolder, expected)
  checkRendererHealth(problems)
  await app.close()

  const own = FLAVOUR.existingInstallProfile
  if (own) {
    log(`== a Workshop that already has data (${own.ownerName}'s): ${own.workshopName}, nothing asked ==`)
    ;({ app, page, problems } = await launch(existing, ENV, { fresh: true })) // as it is: no profile written yet
    await waitUntilReady(page)
    seen.push(...codePuppyProcessesOf(app))
    await page.waitForTimeout(1500) // the welcome would have shown by now
    assert.equal(await page.getByTestId('first-launch').count(), 0, 'an existing user is never put through the welcome again')
    assert.equal(await page.getByTestId('brand').first().innerText(), own.workshopName)
    assert.equal(await page.getByTestId('welcome-title').innerText(), `Welcome back, ${own.ownerName}!`)
    assert.deepEqual(profileFilesWith(existing, own.puppyName), [])
    assert.equal(JSON.parse(readFileSync(path.join(existing, 'profile.json'), 'utf8')).projectsFolder, null, 'no folder chosen: she is asked each time, as before')
    log('  the new options are in her settings:')
    await page.getByTestId('workshop-settings-gear').click()
    for (const id of ['providers', 'model', 'projects-folder', 'look']) await page.getByTestId(`settings-${id}`).waitFor()
    await page.getByTestId('settings-look').locator('summary').click()
    for (const chip of await accentContrast(page)) assert.ok(chip.ratio >= 7, `settings: ${chip.name} chip text is readable (${chip.ratio.toFixed(1)}:1)`)
    await shot(page, '8-existing-settings')
    await page.keyboard.press('Escape')
    checkRendererHealth(problems)
  } else {
    log('== (this build has no profile for installs from before profiles: nothing to check) ==')
  }
  log('PASS: first launch (all steps), restart, and existing installs')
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
  for (const dir of [fresh, existing]) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
process.exit(failed ? 1 : 0)
