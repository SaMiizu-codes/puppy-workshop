// Installed, development and test copies never share mutable data, and the
// test override can never point at real data.
import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { FLAVOUR } from '../../src/main/flavour.js'
import { checkTestDataDir, PREVIEW_VAR, PRODUCT_NAME, resolveAppPaths, TEST_DATA_VAR, UnsafeDataFolderError } from '../../src/main/app-paths.js'

let root
let appDataDir
let tempDir
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'workshop-app-paths-'))
  appDataDir = path.join(root, 'Roaming')
  tempDir = path.join(root, 'Temp')
  mkdirSync(appDataDir)
  mkdirSync(tempDir)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const resolve = (isPackaged, env = {}) => resolveAppPaths({ isPackaged, env, appDataDir, tempDir, version: '0.2.0' })
const unsafe = (error) => error instanceof UnsafeDataFolderError

test('the installed app keeps the existing data folder; development gets its own', () => {
  const installed = resolve(true)
  const dev = resolve(false)
  assert.equal(installed.dataDir, path.join(appDataDir, PRODUCT_NAME))
  assert.equal(dev.dataDir, path.join(appDataDir, `${PRODUCT_NAME} Dev`))
  assert.equal(installed.sandboxDir, path.join(installed.dataDir, 'sandbox'))
  assert.equal(dev.sandboxDir, path.join(dev.dataDir, 'sandbox'))
  assert.deepEqual([installed.title, dev.title], [`${PRODUCT_NAME} 0.2.0`, `${PRODUCT_NAME} (Dev) 0.2.0`])
  assert.notEqual(installed.appUserModelId, dev.appUserModelId, 'separate taskbar identities')
  assert.deepEqual([installed.mode, dev.mode], ['installed', 'dev'])
})

test('a preview is a copy of its own: never the installed folder, never from a packaged build', () => {
  const preview = resolve(false, { [PREVIEW_VAR]: '1' })
  assert.equal(preview.mode, 'preview')
  assert.equal(preview.dataDir, path.join(appDataDir, `${PRODUCT_NAME} Preview`))
  assert.equal(preview.titleSuffix, ' (Preview) 0.2.0')
  assert.match(preview.appUserModelId, /\.preview$/)
  assert.equal(resolve(true, { [PREVIEW_VAR]: '1' }).mode, 'installed', 'a packaged build ignores it')
  assert.equal(resolve(false, { [PREVIEW_VAR]: 'yes' }).mode, 'dev')
  assert.equal(resolve(true).titleSuffix, ' 0.2.0')
  // The test override can't point at the preview's folder either.
  assert.throws(() => resolve(false, { [TEST_DATA_VAR]: path.join(appDataDir, `${PRODUCT_NAME} Preview`) }), unsafe)
})

test('a brand-new-install preview has its own empty folder, and is as protected as the others', () => {
  const fresh = resolve(false, { [PREVIEW_VAR]: '1', WORKSHOP_PREVIEW_NEW: '1' })
  assert.equal(fresh.mode, 'preview')
  assert.equal(fresh.dataDir, path.join(appDataDir, `${PRODUCT_NAME} Preview (new install)`))
  assert.equal(resolve(false, { [PREVIEW_VAR]: '1' }).dataDir, path.join(appDataDir, `${PRODUCT_NAME} Preview`), 'not the new-install folder unless asked')
  assert.equal(resolve(false, { WORKSHOP_PREVIEW_NEW: '1' }).mode, 'dev', 'the new-install switch alone does nothing')
  assert.throws(() => resolve(false, { [TEST_DATA_VAR]: path.join(appDataDir, `${PRODUCT_NAME} Preview (new install)`) }), unsafe)
})

test('a renamed (rehearsal) build gets its own data folder and taskbar identity, never the real ones', () => {
  const rehearsal = resolveAppPaths({ isPackaged: true, env: {}, appDataDir, tempDir, appName: `${PRODUCT_NAME} Install Test` })
  assert.equal(rehearsal.dataDir, path.join(appDataDir, `${PRODUCT_NAME} Install Test`))
  assert.equal(rehearsal.appUserModelId, `${FLAVOUR.appId}.${`${PRODUCT_NAME} Install Test`.toLowerCase().replace(/[^a-z0-9]+/g, '')}`)
  assert.ok(rehearsal.title.startsWith(`${PRODUCT_NAME} Install Test`))
  assert.equal(resolve(true).appUserModelId, FLAVOUR.appId, 'the real app matches the installer appId')
  // Its folder is protected from the test override too.
  const override = { [TEST_DATA_VAR]: path.join(appDataDir, `${PRODUCT_NAME} Install Test`) }
  assert.throws(() => resolveAppPaths({ isPackaged: true, env: override, appDataDir, tempDir, appName: `${PRODUCT_NAME} Install Test` }), unsafe)
  for (const appName of ['', '..', '..\\evil', 'a/b', 'C:\\x', '.hidden', 42]) {
    assert.throws(() => resolveAppPaths({ isPackaged: true, env: {}, appDataDir, tempDir, appName }), unsafe, String(appName))
  }
})

test('a disposable test folder is honoured (installed or not)', () => {
  const requested = path.join(tempDir, 'workshop-e2e-abc', 'data')
  for (const isPackaged of [false, true]) {
    const paths = resolve(isPackaged, { [TEST_DATA_VAR]: requested })
    assert.equal(paths.mode, 'test')
    assert.equal(paths.dataDir, requested)
    assert.equal(paths.sandboxDir, path.join(paths.dataDir, 'sandbox'))
    assert.match(paths.title, /\(Test\)/)
  }
})

test('the test override refuses real or unclear folders (and never falls back to real data)', () => {
  const refused = [
    path.join(appDataDir, PRODUCT_NAME),
    path.join(appDataDir, `${PRODUCT_NAME} Dev`),
    path.join(appDataDir, PRODUCT_NAME, 'sub'),
    appDataDir,
    tempDir,
    path.join(tempDir, 'scratch'), // not workshop-*
    path.join(tempDir, 'workshop-e2e', '..', '..', 'Roaming', PRODUCT_NAME),
    'relative\\workshop-data',
  ]
  for (const requested of refused) {
    assert.throws(() => resolve(true, { [TEST_DATA_VAR]: requested }), unsafe, requested)
    assert.throws(() => resolve(false, { [TEST_DATA_VAR]: requested }), unsafe, requested)
  }
})

test('a link inside temp that leads to real data is followed and refused', (t) => {
  const real = path.join(appDataDir, PRODUCT_NAME)
  mkdirSync(real)
  const link = path.join(tempDir, 'workshop-sneaky')
  try {
    symlinkSync(real, link, 'junction')
  } catch {
    t.skip('cannot create a junction here')
    return
  }
  assert.throws(() => resolve(false, { [TEST_DATA_VAR]: link }), unsafe)
  assert.throws(() => resolve(false, { [TEST_DATA_VAR]: path.join(link, 'data') }), unsafe)
})

test('checkTestDataDir also guards any extra protected folder', () => {
  const guarded = path.join(tempDir, 'workshop-guarded')
  assert.throws(() => checkTestDataDir(path.join(guarded, 'x'), { tempDir, protectedDirs: [guarded] }), unsafe)
  assert.throws(() => checkTestDataDir(tempDir, { tempDir, protectedDirs: [path.join(tempDir, 'workshop-a')] }), unsafe)
})
