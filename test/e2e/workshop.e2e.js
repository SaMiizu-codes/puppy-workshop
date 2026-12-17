// Regression for everything that isn't the chat: the file explorer, the
// editor, project management and the light/dark switch, in the real window,
// on the real Code Puppy engine (offline `test` model), in a throwaway test
// copy whose projects are throwaway folders. Run it in both looks:
//
//   npx electron-vite build && node test/e2e/workshop.e2e.js
//   set WORKSHOP_E2E_THEME=dark && node test/e2e/workshop.e2e.js   (PowerShell: $env:WORKSHOP_E2E_THEME='dark')
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_PROJECTS } from '../helpers/default-projects.js'
import { isAlive } from '../helpers/system.js'
import { checkRendererHealth, codePuppyProcessesOf, launch, log, RUN_THEME, seedThrowawayProjects, shotsWith, waitUntilReady } from './harness.js'
import { testNewProjects } from './new-project.flows.js'
import { checkThemeKeepsEdits, checkThemeRemembered, switchThemeTo } from './theme.flows.js'

const shot = shotsWith('workshop-')
const ENV = { WORKSHOP_TEST_ENGINE_MODEL: 'test' }
const dataDir = mkdtempSync(path.join(os.tmpdir(), 'workshop-e2e-'))
const folders = seedThrowawayProjects(dataDir)
const project = folders.bakery
const outside = path.join(dataDir, 'outside')
const put = (relative, text) => {
  mkdirSync(path.dirname(path.join(project, relative)), { recursive: true })
  writeFileSync(path.join(project, relative), text)
}
put('README.md', '# Bakery\n')
put('src/App.jsx', "export const App = () => 'yum'\n")
put('.env', 'API_KEY=not-a-real-key\n')
put('docs/notes.md', 'notes\n')
mkdirSync(outside, { recursive: true })
writeFileSync(path.join(outside, 'elsewhere.txt'), 'outside\n')
symlinkSync(outside, path.join(project, 'shortcut'), 'junction')
// Garden (throwaway) is a git repository with one commit, for the Changes view.
const repo = folders.garden
writeFileSync(path.join(repo, 'garden.md'), '# Garden\n')
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
git('init', '-q', '-b', 'main')
git('config', 'user.name', 'Workshop Test')
git('config', 'user.email', 'test@example.invalid')
git('config', 'commit.gpgsign', 'false')
git('add', '-A')
git('commit', '-q', '-m', 'first')

const realFolders = () =>
  DEFAULT_PROJECTS.filter((p) => existsSync(p.path)).map((p) =>
    readdirSync(p.path).sort().map((name) => `${p.id}/${name}:${statSync(path.join(p.path, name)).mtimeMs}`).join('|'),
  )
const realBefore = realFolders()

const row = (page, relative) => page.locator(`[data-testid="tree-row"][data-path="${relative}"]`)
const editorOf = (page, relative) => page.locator(`[data-testid="editor"][data-path="${relative}"]`)
async function menuFor(page, relative) {
  await row(page, relative).click({ button: 'right' })
  const menu = page.getByTestId('entry-menu')
  await menu.waitFor()
  return menu
}
async function nameIt(page, value) {
  const input = page.getByTestId('name-input')
  await input.fill(value)
  await page.getByTestId('name-dialog').locator('button[type="submit"]').click()
  await page.getByTestId('name-dialog').waitFor({ state: 'detached' })
}
const watchProcesses = (app) => codePuppyProcessesOf(app)

let failed = false
let app
let page
let problems
const running = []
try {
  ;({ app, page, problems } = await launch(dataDir, ENV))
  await waitUntilReady(page)
  await page.getByRole('button', { name: 'Open Bakery' }).click()
  await page.getByRole('heading', { name: 'Bakery' }).waitFor()
  running.push(...watchProcesses(app))

  log('== the explorer: every name, folders first, links shown but never followed, no Workshop locks ==')
  await page.getByTestId('view-switch').getByRole('button', { name: 'Files' }).click()
  await page.getByTestId('file-tree').waitFor()
  await row(page, 'src').waitFor()
  const names = await page.getByTestId('tree-row').evaluateAll((rows) => rows.map((r) => `${r.dataset.path}${r.dataset.kept === 'yes' ? ' (kept)' : ''}`))
  log(`  ${names.join(', ')}`)
  for (const expected of ['docs', 'src', '.env', 'README.md', 'shortcut (kept)']) assert.ok(names.includes(expected), expected)
  assert.ok(names.indexOf('src') < names.indexOf('README.md'), 'folders first')
  assert.equal(await page.locator('[data-private]').count(), 0, 'no private marks')
  assert.equal(await page.getByTestId('share-strip').count(), 0, 'no sharing strip')
  const envMenu = await (await menuFor(page, '.env')).innerText()
  assert.doesNotMatch(envMenu, /private/i, 'no privacy choices')
  assert.match(envMenu, /Open/)
  await page.keyboard.press('Escape')
  await shot(page, '1-tree')

  log('== the editor: open, edit, the light/dark switch keeps unsaved work, save ==')
  await row(page, 'src').click()
  await row(page, 'src/App.jsx').click()
  const editor = editorOf(page, 'src/App.jsx')
  await editor.waitFor()
  assert.match(await editor.locator('.cm-content').innerText(), /yum/)
  await editor.locator('.cm-content').click()
  await page.keyboard.press('Control+End')
  const typed = '// tasty'
  await page.keyboard.type(typed)
  await checkThemeKeepsEdits({ page, log, shot, dataDir, relative: 'src/App.jsx', editorOf, typed: 'tast' })
  await editor.locator('.cm-content').click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(typed)
  await page.getByTestId('editor-save').click()
  await page.locator('[data-testid="editor-tab"][data-path="src/App.jsx"][data-dirty="no"]').waitFor()
  assert.match(readFileSync(path.join(project, 'src/App.jsx'), 'utf8'), /\/\/ tasty/)
  await shot(page, '2-saved')

  log('== .env opens in the editor like any other file ==')
  await row(page, '.env').click()
  await editorOf(page, '.env').waitFor()
  assert.match(await editorOf(page, '.env').locator('.cm-content').innerText(), /API_KEY/)

  log('== new, rename, Recycle Bin (Windows asks first; the bin is stood in for) ==')
  await page.getByTestId('new-file').click()
  await nameIt(page, 'docs/new.md')
  await row(page, 'docs/new.md').waitFor()
  assert.equal(readFileSync(path.join(project, 'docs/new.md'), 'utf8'), '')
  await (await menuFor(page, 'docs/new.md')).getByRole('menuitem', { name: /Rename or move/ }).click()
  await nameIt(page, 'docs/renamed.md')
  await row(page, 'docs/renamed.md').waitFor()
  assert.ok(existsSync(path.join(project, 'docs/renamed.md')) && !existsSync(path.join(project, 'docs/new.md')))
  await app.evaluate(({ dialog, shell }) => {
    globalThis.__trashed = []
    dialog.showMessageBox = async () => ({ response: 0 })
    shell.trashItem = async (full) => globalThis.__trashed.push(full)
  })
  await (await menuFor(page, 'docs/renamed.md')).getByRole('menuitem', { name: /Recycle Bin/ }).click()
  const trashed = await (async () => {
    for (let i = 0; i < 50; i++) {
      const list = await app.evaluate(() => globalThis.__trashed)
      if (list.length) return list
      await page.waitForTimeout(100)
    }
    return []
  })()
  // The real (long) path: %TEMP% may be given as a Windows short name like USERNA~1.
  assert.deepEqual(trashed.map((full) => path.relative(realpathSync.native(project), full)), [path.join('docs', 'renamed.md')])
  await shot(page, '3-managed')

  log('== the gear: the folder, and Code Puppy\u2019s own permission mode (no Workshop switches) ==')
  await page.getByTestId('project-settings-gear').click()
  const settings = page.getByTestId('project-settings')
  await settings.waitFor()
  assert.equal(await settings.getByTestId('project-path').innerText(), project)
  assert.match(await settings.getByTestId('permission-source').innerText(), /\/permissions/)
  assert.equal(await settings.locator('input[type="checkbox"]').count(), 0, 'no Workshop switches')
  await shot(page, '4-settings')
  await page.keyboard.press('Escape')
  await settings.waitFor({ state: 'detached' })

  log('== Changes: what a chat changed, the repository, commit (Windows asks), push refused honestly ==')
  await page.getByRole('button', { name: '← All projects' }).click()
  await page.getByRole('button', { name: 'Open Garden' }).click()
  await page.getByRole('heading', { name: 'Garden' }).waitFor()
  await page.getByTestId('view-switch').getByRole('button', { name: 'Chat' }).click()
  const box = page.getByTestId('composer-input')
  await box.fill('/permissions read-only')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Enter')
  await page.getByTestId('puppy-message').first().filter({ hasText: /read.only/i }).waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: '+ New chat' }).click()
  await box.fill('please tidy the garden')
  await page.getByTestId('composer-send').click()
  const dialog = page.getByTestId('permission-popup')
  let approvedWrites = 0
  for (let waited = 0; ; waited += 200) {
    assert.ok(waited < 120_000, 'the reply finished')
    if (await dialog.isVisible().catch(() => false)) {
      const writes = /create or change a file/.test(await dialog.innerText())
      approvedWrites += writes ? 1 : 0
      await dialog.getByRole('button', { name: writes ? 'Approve' : 'Deny', exact: true }).click()
    } else if (await page.getByTestId('composer-send').isVisible().catch(() => false)) {
      const phase = await page.getByTestId('puppy-message').last().getAttribute('data-phase').catch(() => 'streaming')
      if (phase !== 'streaming') break
    }
    await page.waitForTimeout(200)
  }
  log(`  file writes approved: ${approvedWrites}`)
  writeFileSync(path.join(repo, 'garden.md'), '# Garden\n\nTulips.\n') // and one change made outside the chat
  await page.getByTestId('view-switch').getByRole('button', { name: 'Changes' }).click()
  await page.getByTestId('changes-room').waitFor()
  if (approvedWrites) {
    await page.getByTestId('changes-file').first().waitFor({ timeout: 30_000 })
    log(`  this chat changed: ${(await page.getByTestId('changes-file').evaluateAll((rows) => rows.map((r) => r.dataset.path))).join(', ')}`)
  }
  await page.getByTestId('scope-uncommitted').click()
  await page.locator('[data-testid="changes-file"][data-path="garden.md"]').waitFor({ timeout: 30_000 })
  await page.locator('[data-testid="changes-file"][data-path="garden.md"]').getByTestId('changes-toggle').click()
  assert.match(await page.getByTestId('changes-diff').first().innerText(), /\+Tulips\./)
  assert.match(await page.getByTestId('git-branch').innerText(), /main/)
  await shot(page, '4b-changes')
  await app.evaluate(({ dialog: windows }) => {
    windows.showMessageBox = async () => ({ response: 0 })
  })
  await page.getByTestId('git-message').fill('Tidy the garden')
  await page.getByTestId('git-commit').click()
  await page.getByTestId('git-said').waitFor({ timeout: 30_000 })
  assert.match(git('log', '-1', '--pretty=%s'), /Tidy the garden/, 'committed through Code Puppy')
  assert.equal(git('status', '--porcelain').trim(), '', 'nothing left uncommitted')
  const push = page.getByTestId('git-push')
  await push.waitFor()
  assert.equal(await push.isDisabled(), true, 'no remote: pushing is refused, with Code Puppy’s reason')
  log(`  push refused: ${await push.getAttribute('title')}`)
  await page.getByTestId('scope-session').click()
  if (approvedWrites) {
    const first = page.getByTestId('changes-file').first()
    const written = await first.getAttribute('data-path')
    await first.locator('.changes__path').click()
    await editorOf(page, written).waitFor({ timeout: 15_000 })
    log(`  opened from Changes in the editor: ${written}`)
  }

  log('== project management: new and existing projects, never overwriting ==')
  await page.getByTestId('view-switch').getByRole('button', { name: 'Chat' }).click()
  const sandbox = path.join(dataDir, 'picked')
  mkdirSync(sandbox, { recursive: true })
  await testNewProjects({ app, page, log, shot, sandbox, dataDir, bakeryChats: 0 })

  log('== light or dark: remembered through a restart ==')
  await switchThemeTo(page, dataDir, 'dark')
  await app.close()
  ;({ app, page, problems } = await launch(dataDir, ENV))
  await waitUntilReady(page)
  running.push(...watchProcesses(app))
  await checkThemeRemembered({ app, page, log, shot, dataDir })
  await page.getByRole('button', { name: 'Open Bakery' }).click()
  await page.getByTestId('view-switch').getByRole('button', { name: 'Files' }).click()
  await row(page, 'src').waitFor()
  assert.match(readFileSync(path.join(project, 'src/App.jsx'), 'utf8'), /\/\/ tasty/, 'the save survived')

  checkRendererHealth(problems)
  log(`PASS: explorer, editor, projects and themes (${RUN_THEME} run)`)
} catch (error) {
  failed = true
  console.error('FAIL:', error?.stack ?? error)
  if (page) await shot(page, 'failure').catch(() => {})
} finally {
  await app?.close().catch(() => {})
  await new Promise((resolve) => setTimeout(resolve, 2000))
  const left = running.filter((p) => isAlive(p.pid))
  log(`  engine processes seen: ${running.length}, still there after closing: ${left.length}`)
  if (left.length) failed = true
  const untouched = JSON.stringify(realFolders()) === JSON.stringify(realBefore)
  log(`  real project folders untouched: ${untouched}`)
  if (!untouched) failed = true
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
process.exit(failed ? 1 : 0)
