import { existsSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { FLAVOUR } from './flavour.js'

// Which copy of the Workshop is running, and so which folders it may change.
//
//   installed  (a packaged build)   %APPDATA%\<its name>            the user's real data for
//                                   "the Workshop"; a renamed rehearsal build gets its own
//   dev        (npm run dev/start)  %APPDATA%\the Workshop Dev   starts fresh, never copied
//   test       (WORKSHOP_DATA_DIR set)  a throwaway folder in %TEMP%
//
// Each copy keeps EVERYTHING it changes in its own data folder: projects and
// their switches, the chat index, the activity notebook, Code Puppy's
// Workshop settings and saved chats, and the puppy's sandbox. Electron's
// one-window lock lives there too, so copies never block or share with each other.
//
// The test override is only honoured for a folder that is clearly
// disposable: inside the system temp folder (links followed) and named
// workshop-*. Anything else stops the app instead of falling back to real data.

export const PRODUCT_NAME = FLAVOUR.productName
export const DEV_FOLDER_NAME = `${PRODUCT_NAME} Dev`
// A development preview for review: a COPY of the personal data (scripts/preview.mjs), so the installed Workshop's own folder is never opened.
export const PREVIEW_FOLDER_NAME = `${PRODUCT_NAME} Preview`
export const PREVIEW_VAR = 'WORKSHOP_PREVIEW'
// A preview that starts as a brand-new install (empty data folder: the welcome and every first-run step), to review onboarding.
export const PREVIEW_NEW_VAR = 'WORKSHOP_PREVIEW_NEW'
export const PREVIEW_NEW_FOLDER_NAME = `${PRODUCT_NAME} Preview (new install)`
export const TEST_DATA_VAR = 'WORKSHOP_DATA_DIR'
export const TEST_FOLDER_PREFIX = 'workshop-'
export const SANDBOX_FOLDER = 'sandbox'
const APP_ID = FLAVOUR.appId

export class UnsafeDataFolderError extends Error {}

const sameOrInside = (folder, place) => {
  const relative = path.relative(folder.toLowerCase(), place.toLowerCase())
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

/** The real location of `place` (junctions and links followed), even if its last parts don't exist yet. */
function realLocation(place) {
  let existing = place
  const missing = []
  while (!existsSync(existing)) {
    const parent = path.dirname(existing)
    if (parent === existing) break
    missing.unshift(path.basename(existing))
    existing = parent
  }
  return path.join(realpathSync.native(existing), ...missing)
}

/**
 * Throws UnsafeDataFolderError unless `requested` is a disposable test folder:
 * <temp>\workshop-…\… (and never one of the real data folders), judged by its
 * real location. Returns the folder as asked for (absolute).
 */
export function checkTestDataDir(requested, { tempDir, protectedDirs = [] }) {
  if (typeof requested !== 'string' || !path.isAbsolute(requested)) {
    throw new UnsafeDataFolderError(`${TEST_DATA_VAR} must be an absolute path`)
  }
  const real = realLocation(path.resolve(requested))
  const temp = realLocation(path.resolve(tempDir))
  const relative = path.relative(temp.toLowerCase(), real.toLowerCase())
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new UnsafeDataFolderError(`${TEST_DATA_VAR} must be inside the temp folder (${temp})`)
  }
  if (!relative.split(path.sep)[0].startsWith(TEST_FOLDER_PREFIX)) {
    throw new UnsafeDataFolderError(`${TEST_DATA_VAR} must be in a temp folder named ${TEST_FOLDER_PREFIX}*`)
  }
  for (const guarded of protectedDirs) {
    const realGuarded = realLocation(guarded)
    if (sameOrInside(realGuarded, real) || sameOrInside(real, realGuarded)) {
      throw new UnsafeDataFolderError(`${TEST_DATA_VAR} overlaps a real Workshop data folder`)
    }
  }
  return path.resolve(requested)
}

/**
 * Where this copy keeps its data. `appDataDir` is Electron's 'appData'
 * (%APPDATA%), `tempDir` the system temp folder.
 * Returns { mode, dataDir, sandboxDir, title, appUserModelId }.
 */
export function resolveAppPaths({ isPackaged, env, appDataDir, tempDir, version, appName = PRODUCT_NAME }) {
  if (typeof appName !== 'string' || !/^[\w '.-]{1,60}$/.test(appName) || appName.startsWith('.')) {
    throw new UnsafeDataFolderError(`the app name ${JSON.stringify(appName)} can\u2019t be used for a data folder`)
  }
  const installedDir = path.join(appDataDir, appName)
  const devDir = path.join(appDataDir, DEV_FOLDER_NAME)
  const previewDir = path.join(appDataDir, PREVIEW_FOLDER_NAME)
  const newPreviewDir = path.join(appDataDir, PREVIEW_NEW_FOLDER_NAME)
  const realDirs = [path.join(appDataDir, PRODUCT_NAME), devDir, previewDir, newPreviewDir, installedDir]
  const requested = env[TEST_DATA_VAR]
  let mode
  let dataDir
  if (requested) {
    mode = 'test'
    dataDir = checkTestDataDir(requested, { tempDir, protectedDirs: realDirs })
  } else if (isPackaged) {
    mode = 'installed'
    dataDir = installedDir
  } else if (env[PREVIEW_VAR] === '1') {
    mode = 'preview'
    dataDir = env[PREVIEW_NEW_VAR] === '1' ? newPreviewDir : previewDir
  } else {
    mode = 'dev'
    dataDir = devDir
  }
  const label = { installed: '', dev: ' (Dev)', preview: ' (Preview)', test: ' (Test)' }[mode]
  // Must match the installer's appId (and so its shortcuts) for the installed app.
  const flavour = appName === PRODUCT_NAME ? '' : `.${appName.toLowerCase().replace(/[^a-z0-9]+/g, '')}`
  return {
    mode,
    dataDir,
    sandboxDir: path.join(dataDir, SANDBOX_FOLDER),
    // The window's title is the Workshop's own name (its profile) plus this suffix, which says which copy and version it is.
    titleSuffix: `${label}${version ? ` ${version}` : ''}`,
    title: `${mode === 'installed' ? appName : PRODUCT_NAME}${label}${version ? ` ${version}` : ''}`,
    appUserModelId: mode === 'installed' ? `${APP_ID}${flavour}` : `${APP_ID}.${mode}`,
  }
}
