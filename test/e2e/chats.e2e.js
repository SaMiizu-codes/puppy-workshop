// Saved chats in the real window, on the REAL Code Puppy engine with the
// offline scripted agent (test/fixtures/engine/scripted_agent.py), in a
// throwaway test copy (own data folder, own engine profile, projects in
// throwaway folders). Covers: an old Workshop chat (read-only view with its
// Thoughts, then continued in Code Puppy 1.0, its files byte-identical);
// markdown and code blocks; Thoughts (expand, folded/open/hidden, copy);
// pictures and dropped files reaching the model; a provider error explained;
// drafts; search, rename, archive, delete; everything again after a restart;
// and recovering from the engine being killed.
//
//   npx electron-vite build && node test/e2e/chats.e2e.js
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { DEFAULT_PROJECTS } from '../helpers/default-projects.js'
import { LEGACY_PROMPTS, writeLegacyChat } from '../helpers/legacy-chat.js'
import { solidPng } from '../helpers/png.js'
import { isAlive } from '../helpers/system.js'
import { checkRendererHealth, codePuppyProcessesOf, launch, log, seedThrowawayProjects, shotsWith, waitUntilReady } from './harness.js'

const shot = shotsWith('chats-')
const ENV = { WORKSHOP_TEST_ENGINE_AGENT: 'scripted' }
const dataDir = mkdtempSync(path.join(os.tmpdir(), 'workshop-chats-e2e-'))
const folders = seedThrowawayProjects(dataDir)
const { id: legacyId, files: legacyFiles } = writeLegacyChat(dataDir, { project: folders.bakery })
const hashes = () => legacyFiles.map((file) => createHash('sha256').update(readFileSync(file)).digest('hex'))
const legacyBefore = hashes()
const recipe = path.join(folders.bakery, 'recipe notes.md')
writeFileSync(recipe, '# Recipe\n')
const PNG = solidPng(64, 64, [0, 160, 60])

const realFolders = () =>
  DEFAULT_PROJECTS.filter((p) => existsSync(p.path)).map((p) =>
    readdirSync(p.path).sort().map((name) => `${p.id}/${name}:${statSync(path.join(p.path, name)).mtimeMs}`).join('|'),
  )
const realBefore = realFolders()

let app
let page
let problems
let savedClipboard = null
const seen = []
const input = () => page.getByTestId('composer-input')
const replies = () => page.getByTestId('puppy-message')
const clipboard = () => app.evaluate(({ clipboard: board }) => board.readText())

async function openBakery() {
  await waitUntilReady(page)
  await page.getByRole('button', { name: 'Open Bakery' }).click()
  await page.getByRole('heading', { name: 'Bakery' }).waitFor()
}

/** Send and wait for the reply to finish; returns the reply's locator. */
async function send(text) {
  const before = await replies().count()
  await input().fill(text)
  await page.getByTestId('composer-send').click()
  const reply = replies().nth(before)
  await reply.waitFor({ timeout: 60_000 })
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid="puppy-message"]')[n]?.dataset.phase !== 'streaming', before, { timeout: 90_000 })
  await page.getByTestId('composer-send').waitFor({ timeout: 30_000 })
  return reply
}

const cloudOf = (reply) => reply.locator('xpath=ancestor::div[contains(@class,"puppy-turn")]').getByTestId('thought-cloud')
async function thoughtsOf(reply) {
  const cloud = cloudOf(reply)
  if ((await cloud.locator('.thoughts__toggle').getAttribute('aria-expanded')) !== 'true') await cloud.locator('.thoughts__toggle').click()
  return cloud.getByTestId('thought-entry').evaluateAll((items) => items.map((item) => `${item.dataset.kind}:${item.innerText.replace(/\s+/g, ' ').trim()}`))
}

async function cardMenu(title, action) {
  const row = page.locator('.chat-card__row').filter({ hasText: title })
  await row.getByTestId('chat-more').click()
  await page.getByTestId(action).click()
}

let failed = false
try {
  ;({ app, page, problems } = await launch(dataDir, ENV))
  savedClipboard = await clipboard()
  await openBakery()
  seen.push(...codePuppyProcessesOf(app))

  log('== an old Workshop chat: read-only, from its original file, with its Thoughts ==')
  await page.getByTestId('chat-problem').filter({ hasText: 'old Workshop' }).waitFor({ timeout: 30_000 })
  assert.equal(await page.getByTestId('legacy-badge').count(), 1)
  const userTexts = await page.getByTestId('user-message').allInnerTexts()
  assert.match(userTexts[0], new RegExp(LEGACY_PROMPTS[0].replace('?', '\\?')))
  assert.match(userTexts[1], /Look at this one/)
  assert.equal(await page.getByTestId('sent-drops').count(), 1, 'the old dropped item is shown as an item')
  assert.equal(await page.getByTestId('composer-send').isDisabled(), true, 'read-only')
  const oldThoughts = await thoughtsOf(replies().nth(1))
  log(`  old Thoughts: ${oldThoughts.join(' | ')}`)
  assert.ok(oldThoughts.some((t) => t.includes('Reading the recipe.')), 'the thinking note')
  assert.ok(oldThoughts.some((t) => t.includes('Opened recipe.md (old Workshop step)')), 'the step only the old notebook recorded')
  await shot(page, '1-legacy')

  log('== continued in Code Puppy 1.0: a copy is handed over, the original is untouched ==')
  await page.getByTestId('continue-legacy').click()
  await page.getByTestId('user-message').nth(1).waitFor({ timeout: 60_000 })
  assert.equal(await page.getByTestId('chat-problem').count(), 0, 'no longer read-only')
  assert.equal(await page.getByTestId('user-message').count(), 2, 'the old messages are still there')
  const continued = await send('think about it')
  assert.match(await continued.innerText(), /Done thinking\./)
  const newThoughts = await thoughtsOf(continued)
  assert.ok(newThoughts.some((t) => t.includes('First thought: sniff.')) && newThoughts.some((t) => t.includes('Second thought: wag.')))
  assert.deepEqual(hashes(), legacyBefore, 'original files byte-identical')
  await page.getByTestId('legacy-badge').filter({ hasText: 'continued' }).waitFor()
  await shot(page, '2-continued')

  log('== markdown and code blocks, copying, Thoughts folded/open/hidden ==')
  await page.getByRole('button', { name: '+ New chat' }).click()
  const report = await send('markdown please')
  await report.locator('h1', { hasText: 'Cookie report' }).waitFor()
  assert.equal(await report.locator('table').count(), 1)
  assert.equal(await report.locator('li').count(), 4)
  assert.equal(await report.locator('strong').first().innerText(), 'bold')
  assert.equal(await report.getByTestId('code-block').count(), 2)
  log('== models and usage: the model on the reply, the badge, and what the usage panel says (and does not) ==')
  assert.match(await report.getByTestId('reply-model').innerText(), /^Answered by \S+/)
  assert.match(await page.getByTestId('model-in-use').innerText(), /^In use: \S+/)
  await page.getByTestId('usage-button').click()
  const usagePanel = page.getByTestId('usage-panel')
  await usagePanel.waitFor()
  assert.match(await usagePanel.getByTestId('usage-model').innerText(), /\S/)
  assert.match(await usagePanel.getByTestId('usage-tokens').innerText(), /\d+ in, \d+ out/, 'tokens the provider reported')
  assert.match(await usagePanel.getByTestId('usage-cost').innerText(), /not a bill/)
  assert.match(await usagePanel.getByTestId('usage-allowance').innerText(), /not provided/)
  assert.ok((await usagePanel.getByTestId('usage-sessions').locator('li').count()) >= 1, 'the chats open in Code Puppy')
  await shot(page, '2b-usage')
  await page.keyboard.press('Escape')
  await usagePanel.waitFor({ state: 'detached' })

  await report.getByTestId('code-block').first().getByRole('button', { name: 'Copy code' }).click()
  assert.equal(await clipboard(), 'def woof():\n    return "woof"')
  await report.getByTestId('copy-reply').click()
  assert.match(await clipboard(), /^# Cookie report[\s\S]*```js\nconst tail = 'wag'\n```$/)
  await report.getByTestId('copy-reply-thoughts').click()
  assert.match(await clipboard(), /^Biscuit\u2019s Thoughts:\n\(thinking\) Formatting a report\.\n\n# Cookie report/)
  await page.getByTestId('thoughts-shown').selectOption('hidden')
  await page.getByTestId('thought-cloud').first().waitFor({ state: 'detached' })
  await page.getByTestId('thoughts-shown').selectOption('open')
  await cloudOf(report).locator('.thoughts__toggle[aria-expanded="true"]').waitFor()
  assert.equal(await page.locator('.thoughts__toggle[aria-expanded="false"]').count(), 0, 'every cloud opens')
  await page.getByTestId('copy-chat-thoughts').check()
  await page.getByTestId('copy-chat').click()
  assert.match(await clipboard(), /You:\nmarkdown please\n\nBiscuit:\nBiscuit\u2019s Thoughts:\n\(thinking\) Formatting a report\./)
  await shot(page, '3-markdown')
  await page.getByTestId('thoughts-shown').selectOption('folded')

  log('== Ctrl+K, the chips, usage, steering and forking (Code Puppy\u2019s own commands underneath) ==')
  await page.keyboard.press('Control+k')
  await page.getByTestId('palette').waitFor()
  await page.getByTestId('palette-item').filter({ hasText: 'Code Puppy' }).nth(5).waitFor({ timeout: 15_000 })
  const offered = await page.getByTestId('palette-item').allInnerTexts()
  const fromPuppy = offered.filter((text) => text.startsWith('Code Puppy'))
  assert.ok(fromPuppy.some((text) => /\/plan\b/.test(text)) && fromPuppy.some((text) => /\/permissions\b/.test(text)), 'Code Puppy\u2019s own commands are listed')
  await page.getByTestId('palette-search').fill('compact')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.querySelector('[data-testid="composer-input"]')?.value.startsWith('/compact'))
  await input().fill('')
  assert.equal(await page.getByTestId('permission-chip').count(), 0, 'the composer area stays clean: permissions live in the gear')
  assert.equal(await page.getByTestId('chat-chips').count(), 0)
  await page.getByTestId('project-settings-gear').click()
  const gear = page.getByTestId('project-settings')
  await gear.waitFor()
  const chip = gear.getByTestId('permission-chip')
  const startMode = await chip.inputValue()
  const other = startMode === 'read-only' ? 'auto' : 'read-only'
  await chip.selectOption(other)
  await page.waitForFunction((mode) => document.querySelector('[data-testid="permission-chip"]')?.value === mode, other, { timeout: 15_000 })
  const said = await gear.getByTestId('permission-mode').innerText()
  assert.match(said, other === 'read-only' ? /asks you before every file change/ : /considers safe/, 'Code Puppy itself reports the new mode')
  await chip.selectOption(startMode)
  await page.waitForFunction((mode) => document.querySelector('[data-testid="permission-chip"]')?.value === mode, startMode, { timeout: 15_000 })
  const plan = gear.getByTestId('plan-chip')
  await plan.filter({ hasText: 'Plan mode off' }).waitFor({ timeout: 15_000 })
  await plan.click()
  await plan.filter({ hasText: 'Plan mode on' }).waitFor({ timeout: 15_000 })
  await plan.click()
  await plan.filter({ hasText: 'Plan mode off' }).waitFor({ timeout: 15_000 })
  await page.keyboard.press('Escape')
  await gear.waitFor({ state: 'detached' })
  log(`  palette: ${offered.length} items (${fromPuppy.length} Code Puppy commands); permission ${startMode} \u2192 ${other} \u2192 back; plan on \u2192 off`)
  const usage = await page.getByTestId('chat-usage').innerText().catch(() => '(none reported)')
  log(`  usage: ${usage}`)
  await input().fill('please answer slowly')
  await page.getByTestId('composer-send').click()
  await page.getByTestId('composer-stop').waitFor()
  await input().fill('and add sprinkles')
  await page.keyboard.press('Control+Enter')
  await page.getByTestId('steer-note').waitFor({ timeout: 15_000 })
  log(`  steering: ${await page.getByTestId('steer-note').innerText()}`)
  await page.getByTestId('composer-send').waitFor({ timeout: 90_000 })
  await cardMenu('markdown please', 'chat-fork')
  await page.locator('.chat-card--current').filter({ hasText: 'Fork of markdown please' }).waitFor({ timeout: 30_000 })
  await replies().first().locator('h1', { hasText: 'Cookie report' }).waitFor({ timeout: 60_000 })
  log('  forked: the copy opens with the same conversation')
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 0 })
  })
  await cardMenu(/^Fork of/, 'chat-delete') // the open, live copy: deleted the native way
  await page.getByTestId('chat-card').filter({ hasText: /^Fork of/ }).waitFor({ state: 'detached', timeout: 30_000 })
  await page.getByTestId('chat-card').filter({ hasText: /^markdown please/ }).click()
  await shot(page, '3b-power')

  log('== a picture and a dropped file reach the model ==')
  await page.getByTestId('picture-input').setInputFiles({ name: 'green.png', mimeType: 'image/png', buffer: PNG })
  await page.getByTestId('waiting-pictures').waitFor()
  const pictureReply = await send('what is in this picture?')
  assert.match(await pictureReply.innerText(), /I got 1 picture\(s\)\./)
  assert.equal(await page.getByTestId('sent-pictures').count(), 1)
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'file', id: 'e2e-files', hidden: true })))
  await page.setInputFiles('#e2e-files', recipe)
  await page.evaluate(() => {
    const transfer = new DataTransfer()
    for (const file of document.getElementById('e2e-files').files) transfer.items.add(file)
    document.getElementById('e2e-files').remove()
    const column = document.querySelector('[data-testid="chat-column"]')
    column.dispatchEvent(new DragEvent('dragover', { dataTransfer: transfer, bubbles: true, cancelable: true }))
    column.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }))
  })
  await page.getByTestId('waiting-drops').waitFor()
  const dropReply = await send('have a look')
  assert.match(await dropReply.innerText(), /Dropped: @"[^"]*recipe notes\.md"/)
  assert.match(await page.getByTestId('user-message').last().innerText(), /recipe notes\.md/, 'shown as an item, not a raw path')
  await shot(page, '4-attachments')

  log('== a provider error is explained, with the details kept ==')
  const limited = await send('hit the rate limit')
  const problem = limited.getByTestId('reply-error')
  assert.equal(await problem.getAttribute('data-kind'), 'usage-limit')
  assert.match(await problem.innerText(), /resets/)
  await problem.getByTestId('error-details-toggle').click()
  assert.match(await problem.getByTestId('error-details').innerText(), /429/)
  await shot(page, '5-error')

  log('== drafts, search, rename, archive, delete ==')
  await input().fill('words I have not sent')
  const boxShows = (value) => page.waitForFunction((v) => document.querySelector('[data-testid="composer-input"]')?.value === v, value, { timeout: 10_000 })
  await page.getByTestId('chat-card').filter({ hasText: 'Old cookie chat' }).click()
  await boxShows('')
  await page.getByTestId('chat-card').filter({ hasText: /^markdown please/ }).click()
  await boxShows('words I have not sent') // the draft came back
  await input().fill('')
  await cardMenu(/^markdown please/, 'chat-rename')
  await page.getByTestId('chat-rename-input').fill('Cookie report chat')
  await page.getByTestId('chat-rename-input').press('Enter')
  await page.getByTestId('chat-card').filter({ hasText: 'Cookie report chat' }).waitFor()
  await page.getByTestId('chat-search').fill('woof')
  const titles = () => page.getByTestId('chat-card').allInnerTexts().then((texts) => texts.map((t) => t.split('\n')[0]))
  for (let waited = 0; JSON.stringify(await titles()) !== JSON.stringify(['Cookie report chat']); waited += 200) {
    assert.ok(waited < 15_000, `found by what was said (showing: ${JSON.stringify(await titles())})`)
    await page.waitForTimeout(200)
  }
  await page.getByTestId('chat-search').fill('')
  await cardMenu('Cookie report chat', 'chat-archive')
  await page.getByTestId('chat-card').filter({ hasText: 'Cookie report chat' }).waitFor({ state: 'detached' })
  await page.getByTestId('show-archived').check()
  await page.getByTestId('chat-card').filter({ hasText: 'Cookie report chat' }).waitFor()
  await cardMenu('Cookie report chat', 'chat-archive') // bring it back
  await page.getByTestId('show-archived').uncheck()
  await page.getByTestId('chat-card').filter({ hasText: 'Cookie report chat' }).waitFor()
  assert.equal(await page.locator('.chat-card__row').filter({ hasText: 'Old cookie chat' }).getByTestId('chat-more').count(), 1)
  await page.locator('.chat-card__row').filter({ hasText: 'Old cookie chat' }).getByTestId('chat-more').click()
  assert.equal(await page.getByTestId('chat-delete').count(), 0, 'old Workshop chats can\u2019t be deleted')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '+ New chat' }).click()
  await send('a chat to delete')
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 0 })
  })
  await cardMenu('a chat to delete', 'chat-delete')
  try {
    await page.getByTestId('chat-card').filter({ hasText: 'a chat to delete' }).waitFor({ state: 'detached', timeout: 20_000 })
  } catch (error) {
    // Say what the window and the app said, so a failure here explains itself.
    const alerts = await page.getByRole('alert').allInnerTexts().catch(() => [])
    log(`  delete did not finish: alerts=${JSON.stringify(alerts)} problems=${JSON.stringify(problems)}`)
    throw error
  }
  await shot(page, '6-managed')

  log('== after a restart: the chats, their markdown, pictures and Thoughts are all back ==')
  await app.close()
  ;({ app, page, problems } = await launch(dataDir, ENV))
  await openBakery()
  seen.push(...codePuppyProcessesOf(app))
  await page.getByTestId('chat-card').filter({ hasText: 'Cookie report chat' }).click()
  const again = replies().first()
  await again.locator('h1', { hasText: 'Cookie report' }).waitFor({ timeout: 60_000 })
  assert.equal(await again.getByTestId('code-block').count(), 2)
  assert.ok((await thoughtsOf(again)).some((t) => t.includes('Formatting a report.')), 'saved thinking notes come back')
  assert.equal(await page.getByTestId('sent-pictures').count(), 1, 'the picture is still with its message')
  await page.getByTestId('chat-card').filter({ hasText: 'Old cookie chat' }).click()
  await page.getByTestId('user-message').nth(2).waitFor({ timeout: 60_000 })
  assert.ok((await thoughtsOf(replies().nth(1))).some((t) => t.includes('Opened recipe.md (old Workshop step)')), 'the continued old chat keeps its Thoughts')
  await shot(page, '7-restarted')

  log('== the engine is killed: it comes back by itself, and the chat carries on ==')
  const engines = codePuppyProcessesOf(app)
  assert.ok(engines.length > 0)
  for (const { pid } of engines) {
    try {
      execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {} // already gone with its parent's tree
  }
  await page.getByTestId('status').filter({ hasNotText: 'Ready to help' }).waitFor({ timeout: 30_000 })
  await page.getByTestId('status').filter({ hasText: 'Ready to help' }).waitFor({ timeout: 90_000 })
  seen.push(...codePuppyProcessesOf(app))
  const recovered = await send('still there?')
  assert.match(await recovered.innerText(), /Woof!/)

  assert.deepEqual(hashes(), legacyBefore, 'original old-Workshop files byte-identical at the end')
  checkRendererHealth(problems)
  log('PASS: saved chats, attachments, markdown, Thoughts, legacy chats and recovery on the real engine')
} catch (error) {
  failed = true
  console.error('FAIL:', error?.stack ?? error)
  if (page) await shot(page, 'failure').catch(() => {})
} finally {
  if (app && savedClipboard !== null) await app.evaluate(({ clipboard: board }, text) => board.writeText(text), savedClipboard).catch(() => {})
  await app?.close().catch(() => {})
  await new Promise((resolve) => setTimeout(resolve, 2000))
  const left = seen.filter((p) => isAlive(p.pid))
  log(`  engine processes seen: ${seen.length}, still there after closing: ${left.length}`)
  if (left.length) failed = true
  const untouched = JSON.stringify(realFolders()) === JSON.stringify(realBefore)
  log(`  real project folders untouched: ${untouched}`)
  if (!untouched) failed = true
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
process.exit(failed ? 1 : 0)
