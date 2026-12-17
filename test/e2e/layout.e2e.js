// The window's layout at normal and small sizes, in the real app (own throwaway
// data and engine profile, the offline scripted agent), light or dark
// (WORKSHOP_E2E_THEME): the model selector (with its empty state), the settings
// gear with Code Puppy's permission mode, the Usage panel and the composer
// stay on screen and reachable; the topbar never overflows; the composer area
// stays clean. Old (read-only) chats and new chats.
//
//   npx electron-vite build && node test/e2e/layout.e2e.js
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { writeLegacyChat } from '../helpers/legacy-chat.js'
import { isAlive } from '../helpers/system.js'
import { checkRendererHealth, codePuppyProcessesOf, launch, log, seedThrowawayProjects, shotsWith, waitUntilReady } from './harness.js'

const shot = shotsWith('layout-')
const SIZES = [
  [1100, 780],
  [900, 640],
  [760, 560], // the smallest the window can be
]
const dataDir = mkdtempSync(path.join(os.tmpdir(), 'workshop-layout-e2e-'))
const folders = seedThrowawayProjects(dataDir)
writeLegacyChat(dataDir, { project: folders.bakery })

let app
let page
let problems
let failed = false
const seen = []

const resize = async (width, height) => {
  await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(...size), [width, height])
  await page.waitForFunction((w) => window.innerWidth <= w + 20, width)
  await page.waitForTimeout(300)
}

/** The element is on screen (inside the window) and not clipped by its own box. */
async function assertReachable(testId, label, size) {
  const target = page.getByTestId(testId).first()
  await target.scrollIntoViewIfNeeded()
  const box = await target.boundingBox()
  assert.ok(box, `${label} is drawn at ${size}`)
  const view = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }))
  assert.ok(box.x >= -1 && box.y >= -1 && box.x + box.width <= view.width + 1 && box.y + box.height <= view.height + 1, `${label} is inside the window at ${size} (${JSON.stringify(box)} in ${view.width}x${view.height})`)
}

async function checkTopbar(size) {
  const report = await page.evaluate(() => {
    const back = [...document.querySelectorAll('.topbar .button')].find((button) => /All projects/.test(button.textContent))
    const rect = back.getBoundingClientRect()
    return {
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      backOverflow: back.scrollWidth - back.clientWidth,
      backOneLine: (() => {
        const range = document.createRange()
        range.selectNodeContents(back)
        return new Set([...range.getClientRects()].map((line) => Math.round(line.top))).size === 1
      })(),
      backRight: rect.right,
      width: window.innerWidth,
    }
  })
  assert.ok(report.pageOverflow <= 0, `no sideways scrolling at ${size} (${report.pageOverflow}px)`)
  assert.ok(report.backOverflow <= 0, `the All projects text fits its button at ${size}`)
  assert.ok(report.backOneLine, `All projects stays on one line at ${size}`)
  assert.ok(report.backRight <= report.width, 'the button is inside the window')
  await assertReachable('about-button', 'the Workshop badge', size)
}

async function checkControls(size, { readOnly }) {
  const model = page.getByTestId('chat-model')
  await assertReachable('chat-model', 'the model selector', size)
  const state = await model.getAttribute('data-state')
  assert.ok(['loading', 'ready', 'empty'].includes(state), `a model selector state (${state})`)
  if (state === 'empty') {
    assert.match(await model.locator('option').first().innerText(), /No models available/)
    assert.match(await page.getByTestId('chat-model-note').innerText(), /no models to offer yet/)
    assert.equal(await model.isDisabled(), true)
  }
  if (readOnly) assert.equal(await model.isDisabled(), true, 'an old read-only chat can\u2019t switch the model')
  await assertReachable('usage-button', 'the Usage button', size)
  await assertReachable('project-settings-gear', 'the settings gear', size)
  await assertReachable('composer-input', 'the message box', size)
  if (!readOnly) await assertReachable('composer-send', 'Send', size)
  assert.equal(await page.getByTestId('chat-chips').count(), 0, 'nothing but the message box, pictures and Send around the composer')
  return state
}

async function checkDialogs(size) {
  await page.getByTestId('usage-button').click()
  const usage = page.getByTestId('usage-panel')
  await usage.waitFor()
  await assertReachable('usage-panel', 'the Usage panel', size)
  assert.match(await usage.getByTestId('usage-allowance').innerText(), /not provided/)
  await page.keyboard.press('Escape')
  await usage.waitFor({ state: 'detached' })

  await page.getByTestId('project-settings-gear').click()
  const gear = page.getByTestId('project-settings')
  await gear.waitFor()
  await assertReachable('permission-chip', 'the Permissions dropdown in the gear', size)
  const options = await gear.getByTestId('permission-chip').locator('option').allInnerTexts()
  assert.ok(['Ask first', 'Auto', 'Full'].every((label) => options.includes(label)), `Code Puppy\u2019s three modes: ${options.join(', ')}`)
  await shot(page, `gear-${size}`)
  await page.keyboard.press('Escape')
  await gear.waitFor({ state: 'detached' })
}

try {
  ;({ app, page, problems } = await launch(dataDir, { WORKSHOP_TEST_ENGINE_AGENT: 'scripted' }))
  await waitUntilReady(page)
  seen.push(...codePuppyProcessesOf(app))
  await page.getByRole('button', { name: 'Open Bakery' }).click()
  await page.getByRole('heading', { name: 'Bakery' }).waitFor()
  await page.getByTestId('chat-problem').filter({ hasText: 'old Workshop' }).waitFor({ timeout: 30_000 })

  const states = new Set()
  log('== an old (read-only) chat, at each size ==')
  for (const [width, height] of SIZES) {
    const size = `${width}x${height}`
    await resize(width, height)
    await checkTopbar(size)
    states.add(await checkControls(size, { readOnly: true }))
    await checkDialogs(size)
    await shot(page, `legacy-${size}`)
    log(`  ${size}: ok`)
  }

  log('== a new chat, at each size ==')
  await page.getByRole('button', { name: '+ New chat' }).click()
  await page.getByTestId('composer-input').waitFor()
  for (const [width, height] of SIZES) {
    const size = `${width}x${height}`
    await resize(width, height)
    await checkTopbar(size)
    states.add(await checkControls(size, { readOnly: false }))
    await checkDialogs(size)
    await shot(page, `new-${size}`)
    log(`  ${size}: ok`)
  }
  log(`  model selector states seen: ${[...states].join(', ')}`)
  checkRendererHealth(problems)
  log('PASS: layout at small sizes, model selector, gear permissions, usage panel')
} catch (error) {
  failed = true
  console.error('FAIL:', error?.stack ?? error)
  await shot(page, 'failure').catch(() => {})
} finally {
  await app?.close().catch(() => {})
  await new Promise((resolve) => setTimeout(resolve, 2000))
  const left = seen.filter((p) => isAlive(p.pid))
  log(`  engine processes seen: ${seen.length}, still there after closing: ${left.length}`)
  if (left.length) failed = true
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
process.exit(failed ? 1 : 0)
