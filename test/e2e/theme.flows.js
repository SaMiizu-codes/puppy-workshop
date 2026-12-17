// Light or dark (the sun/moon switch): instant, nothing she has open or
// unsaved is touched, and remembered through a restart, with the window and
// Windows' title bar matching from the first paint.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { RUN_THEME } from './harness.js'

const OTHER = { light: 'dark', dark: 'light' }

/** The theme the page shows now: <html data-theme> ('light' has no tag). */
export const themeOf = (page) => page.evaluate(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))

const remembered = (dataDir) => JSON.parse(readFileSync(path.join(dataDir, 'appearance.json'), 'utf8')).theme
const backgroundOf = (page, selector) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).backgroundColor)

/** Flip the switch until the page shows `theme`, and main has written it down. */
export async function switchThemeTo(page, dataDir, theme) {
  if ((await themeOf(page)) !== theme) await page.getByTestId('theme-toggle').first().click()
  assert.equal(await themeOf(page), theme)
  assert.equal(await page.getByTestId('theme-toggle').first().getAttribute('aria-pressed'), String(theme === 'dark'))
  for (let tries = 0; tries < 50 && remembered(dataDir) !== theme; tries += 1) await page.waitForTimeout(100)
  assert.equal(remembered(dataDir), theme, 'main remembers it in appearance.json')
}

/** Mid-edit, with unsaved changes: the switch repaints and touches nothing else. */
export async function checkThemeKeepsEdits({ page, log, shot, dataDir, relative, editorOf, typed }) {
  log('== light or dark: instant, and her unsaved work is untouched ==')
  const editor = editorOf(page, relative)
  const before = { text: await editor.locator('.cm-content').innerText(), paper: await backgroundOf(page, '.cm-editor') }
  const tab = page.locator(`[data-testid="editor-tab"][data-path="${relative}"]`)
  assert.equal(await tab.getAttribute('data-dirty'), 'yes', 'starts with unsaved changes')

  await switchThemeTo(page, dataDir, OTHER[RUN_THEME])
  await shot(page, `8b-${OTHER[RUN_THEME]}-mid-edit`)
  assert.notEqual(await backgroundOf(page, '.cm-editor'), before.paper, 'the editor repainted')
  assert.equal(await editor.locator('.cm-content').innerText(), before.text, 'the same text')
  assert.equal(await tab.getAttribute('data-dirty'), 'yes', 'still unsaved')
  assert.ok(before.text.includes(typed))

  await switchThemeTo(page, dataDir, RUN_THEME)
  assert.equal(await backgroundOf(page, '.cm-editor'), before.paper, 'and back')
  await editor.locator('.cm-content').click()
  await page.keyboard.press('Control+z') // the undo history survived too
  assert.ok(!(await editor.locator('.cm-content').innerText()).includes(typed), 'undo still works after switching')
  log(`  ${RUN_THEME} -> ${OTHER[RUN_THEME]} -> ${RUN_THEME}: repainted at once; text, unsaved dot and undo kept`)
}

/** After a restart: the window, its title bar and the page start in the remembered theme. */
export async function checkThemeRemembered({ app, page, log, shot, dataDir }) {
  log('== light or dark: remembered through a restart, from the first paint ==')
  assert.equal(await themeOf(page), 'dark', 'the page')
  const window = await app.evaluate(({ BrowserWindow, nativeTheme }) => ({
    background: BrowserWindow.getAllWindows()[0].getBackgroundColor().toLowerCase(),
    titleBar: nativeTheme.themeSource,
  }))
  assert.deepEqual(window, { background: '#1c2339', titleBar: 'dark' }, 'the window and the title bar')
  await page.getByTestId('theme-toggle').waitFor() // on the home screen too
  await shot(page, '6b-home-remembered-dark')
  await switchThemeTo(page, dataDir, RUN_THEME)
  const after = await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)
  assert.equal(after, RUN_THEME === 'dark' ? 'dark' : 'system', 'the title bar follows the switch')
  log(`  started dark (window, title bar, page); the home screen has the switch; back to ${RUN_THEME}`)
}
