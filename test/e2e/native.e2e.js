// The real Workshop window on the REAL Code Puppy 1.0 engine, in a throwaway
// test copy: its own data folder and its own engine profile under %TEMP%,
// pydantic-ai's offline `test` model (no network, no login), and the
// built-in projects in throwaway folders (never Alex's real ones).
//
//   npx electron-vite build && node test/e2e/native.e2e.js
//
// Checks the M2 acceptance points that need a real window: paste (real
// clipboard + Ctrl+V), keys, slash commands with Code Puppy's completions,
// native approvals with every option, Stop, and nothing left running.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_PROJECTS } from '../helpers/default-projects.js'
import { isAlive } from '../helpers/system.js'
import { checkRendererHealth, codePuppyProcessesOf, launch, log, seedThrowawayProjects, shotsWith, waitUntilReady } from './harness.js'

const shot = shotsWith('native-')
const dataDir = mkdtempSync(path.join(os.tmpdir(), 'workshop-native-e2e-'))
const projectFolders = seedThrowawayProjects(dataDir)
// The REAL built-in project folders: their top level (names, sizes, times) must not change.
const realFolders = () =>
  DEFAULT_PROJECTS.filter((project) => existsSync(project.path)).map((project) =>
    readdirSync(project.path).sort().map((name) => {
      const stats = statSync(path.join(project.path, name))
      return `${project.id}/${name}:${stats.size}:${stats.mtimeMs}`
    }).join('|'),
  )
const realBefore = realFolders()
const { app, page, problems } = await launch(dataDir, { WORKSHOP_TEST_ENGINE_MODEL: 'test' })
const input = page.getByTestId('composer-input')
const paste = async (text) => {
  await app.evaluate(({ clipboard }, value) => clipboard.writeText(value), text)
  await input.focus()
  await page.keyboard.press('Control+V')
}
const userTexts = () => page.getByTestId('user-message').allInnerTexts()

let failed = false
try {
  await waitUntilReady(page)
  await page.getByRole('button', { name: 'Open Bakery' }).click()
  await page.getByRole('heading', { name: 'Bakery' }).waitFor()
  await waitUntilReady(page)
  await shot(page, 'ready')

  log('== first, the native permission mode: read-only, so the test model changes nothing ==')
  await input.fill('/permissions read-only')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Enter')
  await page.getByTestId('puppy-message').first().filter({ hasText: /read.only/i }).waitFor({ timeout: 30_000 })
  await page.getByTestId('composer-send').waitFor()

  log('== paste: multiline, indentation, CRLF, unicode; never sends ==')
  const pasted = 'line one\r\n\r\n    indented code();\r\n\ttabbed \u2014 \u00e9moji \ud83d\udc36\r\nlast line'
  await paste(pasted)
  assert.equal(await input.inputValue(), pasted.replace(/\r\n/g, '\n'), 'pasted verbatim (the textarea makes line endings plain)')
  assert.equal((await userTexts()).length, 1, 'pasting never sends (only the command before it)')

  log('== keys: Shift+Enter is a new line, Enter sends ==')
  await input.press('End')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('typed after')
  assert.match(await input.inputValue(), /last line\ntyped after$/)
  await page.keyboard.press('Enter')
  await page.getByTestId('user-message').nth(1).waitFor()
  assert.equal(await input.inputValue(), '', 'sent: the box is empty')
  assert.equal((await userTexts())[1], `${pasted.replace(/\r\n/g, '\n')}\ntyped after`, 'shown exactly as pasted and typed')
  // The test model asks to use tools; read-only holds them as approvals. Deny each, then the reply ends.
  const approvals = page.getByTestId('permission-popup')
  const replyDone = () =>
    page.evaluate(() => {
      const last = [...document.querySelectorAll('[data-testid="puppy-message"]')].at(-1)
      return Boolean(last) && last.dataset.phase !== 'streaming' && Boolean(document.querySelector('[data-testid="composer-send"]'))
    })
  for (let waited = 0; !(await replyDone()); waited += 200) {
    assert.ok(waited < 120_000, 'the reply finished')
    if (await approvals.isVisible().catch(() => false)) await approvals.getByRole('button', { name: 'Deny' }).click()
    await page.waitForTimeout(200)
  }

  log('== a long paste (150,000 characters) goes in whole ==')
  const long = Array.from({ length: 3000 }, (_, i) => `row ${String(i).padStart(4, '0')} ${'x'.repeat(40)}`).join('\n')
  await paste(long)
  assert.equal((await input.inputValue()).length, long.length)
  await input.fill('')

  log('== slash commands: Code Puppy\u2019s completions, then the command runs natively ==')
  await page.getByTestId('composer-send').waitFor()
  await input.fill('/perm')
  await page.getByTestId('command-menu').waitFor({ timeout: 15_000 })
  const offered = await page.getByTestId('command-option').allInnerTexts()
  log(`  offered: ${offered.slice(0, 4).join(' | ').replace(/\n/g, ' ')}`)
  assert.ok(offered.some((text) => text.includes('/permissions')))
  await page.keyboard.press('Tab')
  assert.match(await input.inputValue(), /^\/permissions/)
  await input.fill('')
  await shot(page, 'command')

  log('== native approval: every option, and the answer goes back ==')
  // The offline test model only calls tools on a chat's first turn: start a fresh chat.
  await page.getByRole('button', { name: '+ New chat' }).click()
  await input.fill('please do something')
  await page.keyboard.press('Enter')
  const dialog = page.getByTestId('permission-popup')
  await dialog.waitFor({ timeout: 60_000 })
  const options = await dialog.getByTestId('question-option').allInnerTexts()
  log(`  options: ${options.join(' / ')}`)
  assert.deepEqual(options, ['Approve', 'Approve for this session', 'Deny'])
  assert.equal(await dialog.getByTestId('question-copy').isVisible(), true, 'the request can be copied without answering it')
  await shot(page, 'approval')
  await page.keyboard.press('Control+C') // copying text must never answer
  assert.equal(await dialog.isVisible(), true, 'Ctrl+C did not answer the approval')
  await dialog.getByTestId('question-typed').fill('not now, thanks')
  await dialog.getByTestId('question-submit').click()

  log('== Stop from inside the next approval ends the turn ==')
  // The model asks again straight away; the dialog covers the Stop button, so it has its own.
  await dialog.getByTestId('question-stop').click({ timeout: 30_000 })
  await page.getByTestId('composer-send').waitFor({ timeout: 60_000 })
  assert.equal(await dialog.isVisible(), false, 'the waiting approval was withdrawn')
  await shot(page, 'after-stop')

  assert.deepEqual(readdirSync(projectFolders.bakery), [], 'read-only: the test model changed nothing, even in the throwaway project')
  checkRendererHealth(problems)
  log('PASS: native Workshop on the real engine')
} catch (error) {
  failed = true
  console.error('FAIL:', error?.stack ?? error)
  await shot(page, 'failure').catch(() => {})
} finally {
  const running = codePuppyProcessesOf(app)
  await app.close()
  await new Promise((resolve) => setTimeout(resolve, 2000))
  const left = running.filter((p) => isAlive(p.pid))
  log(`  engine processes while running: ${running.length}, still there after closing: ${left.length}`)
  if (!running.length || left.length) failed = true
  const realAfter = realFolders()
  log(`  real project folders untouched: ${JSON.stringify(realAfter) === JSON.stringify(realBefore)}`)
  if (JSON.stringify(realAfter) !== JSON.stringify(realBefore)) failed = true
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
process.exit(failed ? 1 : 0)
