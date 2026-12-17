// About and updates in the real window, on the real Code Puppy engine
// (offline `test` model), in a throwaway test copy. The release list comes
// from a file (WORKSHOP_TEST_UPDATES_FEED) and `uv` is a stand-in that only
// records what it was asked (WORKSHOP_TEST_UV): the real Code Puppy installation
// is never touched.
//
//   npx electron-vite build && node test/e2e/updates.e2e.js
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isAlive } from '../helpers/system.js'
import { checkRendererHealth, codePuppyProcessesOf, launch, log, seedThrowawayProjects, shotsWith, waitUntilReady } from './harness.js'

const shot = shotsWith('updates-')
const dataDir = mkdtempSync(path.join(os.tmpdir(), 'workshop-updates-e2e-'))
seedThrowawayProjects(dataDir)
const feed = path.join(dataDir, 'feed.json')
writeFileSync(feed, JSON.stringify({ releases: { '1.0.5': [{}], '1.0.6': [{}], '1.0.7': [{}], '1.1.0rc1': [{}] } }))
const uvLog = path.join(dataDir, 'uv-calls.jsonl')
const ENV = {
  WORKSHOP_TEST_ENGINE_MODEL: 'test',
  WORKSHOP_TEST_UPDATES_FEED: feed,
  WORKSHOP_TEST_UV: fileURLToPath(new URL('../helpers/fake-uv.js', import.meta.url)),
  WORKSHOP_TEST_UV_LOG: uvLog,
}

let app
let page
let problems
const seen = []
let failed = false
try {
  ;({ app, page, problems } = await launch(dataDir, ENV))
  await waitUntilReady(page)
  seen.push(...codePuppyProcessesOf(app))

  log('== About: versions, and whether this Code Puppy was checked with this Workshop ==')
  await page.getByTestId('about-button').click()
  const about = page.getByTestId('about-dialog')
  await about.getByTestId('about-badge').waitFor()
  const codePuppy = await about.getByTestId('about-code-puppy').innerText()
  log(`  ${await about.getByTestId('about-workshop').innerText()} | ${codePuppy.replace(/\s+/g, ' ')}`)
  assert.equal(await about.getByTestId('about-badge').getAttribute('data-status'), 'verified')
  assert.match(codePuppy, /1\.0\.6 \(engine 0\.81\.0\)/)

  log('== a newer, unchecked version: only with an explicit "I understand", and Windows asks ==')
  await about.getByTestId('check-updates').click()
  await about.getByTestId('update-result').waitFor()
  assert.match(await about.getByTestId('update-result').innerText(), /1\.0\.7 is available\./, 'the newest stable one, not the pre-release')
  assert.equal(await about.getByTestId('install-update').isDisabled(), true, 'not without the yes')
  await about.getByTestId('update-understood').check()
  let asked = null
  await app.evaluate(({ dialog }) => {
    globalThis.__asked = null
    dialog.showMessageBox = async (_window, options) => ((globalThis.__asked = options), { response: 0 })
  })
  await shot(page, '1-update')
  await about.getByTestId('install-update').click()
  await about.getByTestId('update-said').waitFor({ timeout: 120_000 })
  asked = await app.evaluate(() => globalThis.__asked)
  assert.match(asked.message, /Install Code Puppy 1\.0\.7\?/)
  assert.match(asked.detail, /hasn\u2019t been checked with this Workshop/)
  const calls = readFileSync(uvLog, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  assert.deepEqual(calls, [['tool', 'install', 'code-puppy==1.0.7', '--force']], 'exactly the pinned version')
  log(`  uv was asked: ${calls[0].join(' ')}; the window says: ${await about.getByTestId('update-said').innerText()}`)
  assert.match(await about.getByTestId('update-said').innerText(), /didn\u2019t finish as expected \(Code Puppy is 1\.0\.6\)/, 'the stand-in installed nothing, and the window says so honestly')
  await page.getByTestId('status').filter({ hasText: 'Ready to help' }).waitFor({ timeout: 60_000 })
  seen.push(...codePuppyProcessesOf(app))

  log('== Code Puppy\u2019s own page, in a window of its own ==')
  const opened = app.waitForEvent('window')
  await about.getByTestId('open-engine-page').click()
  const enginePage = await opened
  await enginePage.waitForLoadState('domcontentloaded')
  const where = new URL(enginePage.url())
  assert.equal(where.hostname, '127.0.0.1')
  assert.ok(where.searchParams.get('token'), 'the page carries this launch\u2019s token')
  await enginePage.waitForSelector('#root *', { timeout: 30_000 })
  log(`  opened ${where.origin} (title: ${await enginePage.title()})`)
  await enginePage.close()
  await page.keyboard.press('Escape')

  checkRendererHealth(problems)
  log('PASS: about, updates and Code Puppy\u2019s own page')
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
  if (!existsSync(uvLog)) log('  (uv stand-in never ran)')
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
process.exit(failed ? 1 : 0)
