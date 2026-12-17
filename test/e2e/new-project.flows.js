// New Project window, driven through the real app. Only touches throwaway
// folders under `sandbox`; the Windows folder picker is stood in for, since
// a test can't click a native dialog.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/** Make the next "Choose…" click pick `folder` (or cancel, if null). */
function answerPicker(app, folder) {
  return app.evaluate(({ dialog }, chosen) => {
    dialog.showOpenDialog = async () => (chosen ? { canceled: false, filePaths: [chosen] } : { canceled: true, filePaths: [] })
  }, folder)
}

const contentsOf = (folder) =>
  readdirSync(folder)
    .sort()
    .map((name) => `${name}=${readFileSync(path.join(folder, name), 'utf8')}`)

/** For every shelf: do its folders' flat bottoms (y=195 of 214) rest on its plank? */
function measureShelves() {
  return [...document.querySelectorAll('[data-testid="shelf"]')].map((shelf) => {
    const plank = shelf.querySelector('.shelf__plank').getBoundingClientRect()
    const bottoms = [...shelf.querySelectorAll('.folder-art')].map((svg) => {
      const r = svg.getBoundingClientRect()
      return r.top + (r.height * 195) / 214
    })
    return { folders: bottoms.length, resting: bottoms.every((y) => y > plank.top && y < plank.bottom) }
  })
}

/**
 * Biscuit's sideways position and his bubble's size. (Not the height on screen:
 * a new shelf can legitimately push everything down.)
 */
function measurePuppy() {
  const face = document.querySelector('.home__hello .puppy-face').getBoundingClientRect()
  const bubble = document.querySelector('.home__hello .speech').getBoundingClientRect()
  return { faceX: face.x, bubbleWidth: bubble.width, bubbleHeight: bubble.height }
}

async function openDialog(page, choice) {
  await page.getByRole('button', { name: 'Open New Project' }).click()
  const dialog = page.getByTestId('new-project-dialog')
  await dialog.waitFor()
  await page.waitForTimeout(450) // let the 0.35s pop-in finish, so screenshots aren't half-faded
  if (choice) await dialog.getByRole('button', { name: choice }).click()
  return dialog
}

const pickLook = async (dialog, color, icon) => {
  await dialog.locator(`label.choice[title="${color}"]`).click()
  await dialog.locator(`label.choice[title="${icon}"]`).click()
}

async function closeDialog(page) {
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByTestId('new-project-dialog').waitFor({ state: 'detached' })
}

/** `bakeryChats`: how many saved chats Bakery has by the time this runs (checked at the end). */
export async function testNewProjects({ app, page, log, shot, sandbox, dataDir, bakeryChats: expectedChats = 2 }) {
  const parent = path.join(sandbox, 'My Projects')
  const existing = path.join(sandbox, 'Secret Garden')
  mkdirSync(parent, { recursive: true })
  mkdirSync(existing, { recursive: true })
  writeFileSync(path.join(existing, 'notes.txt'), 'plant tulips')
  const existingBefore = contentsOf(existing)
  const cookieJar = path.join(parent, 'Cookie Jar')

  await page.getByRole('button', { name: '← All projects' }).click()
  await page.getByTestId('puppy-says').waitFor()
  const puppyBefore = await page.evaluate(measurePuppy)

  log('== new project: create ==')
  let dialog = await openDialog(page)
  await page.mouse.move(0, 0)
  await page.waitForTimeout(300) // let the card under the mouse settle back from its hover tilt
  await shot(page, 'new-1-choose')
  await dialog.getByRole('button', { name: /Start a brand-new project/ }).click()
  await dialog.getByLabel('What’s it called?').fill('Cookie Jar')
  await answerPicker(app, parent)
  await dialog.getByRole('button', { name: 'Choose…' }).click()
  await dialog.getByTestId('chosen-folder').filter({ hasText: parent }).waitFor()
  await pickLook(dialog, 'Rose', 'Moon')
  await shot(page, 'new-2-create-form')

  await dialog.getByRole('button', { name: 'Next' }).click()
  await dialog.getByTestId('planned-folder').filter({ hasText: cookieJar }).waitFor()
  assert.equal(existsSync(cookieJar), false, 'nothing is created before saying yes')
  log('  "Next" only asks; the folder does not exist yet')
  await shot(page, 'new-3-confirm')

  await dialog.getByRole('button', { name: 'Yes, create it' }).click()
  await page.getByRole('button', { name: 'Open Cookie Jar' }).waitFor()
  await page.getByTestId('puppy-says').filter({ hasText: 'Hooray' }).waitFor()
  assert.deepEqual(readdirSync(cookieJar), [], 'a brand-new project starts as one empty folder')
  log(`  created ${cookieJar} (empty) and it is on the shelf`)
  await page.mouse.move(0, 0)
  await page.waitForTimeout(1000)
  const puppyAfter = await page.evaluate(measurePuppy)
  assert.deepEqual(puppyAfter, puppyBefore, 'Biscuit and his bubble stay put when his message changes')
  log(`  Biscuit stayed at x=${puppyAfter.faceX.toFixed(0)} while cheering`)
  await shot(page, 'home-3-project-added')

  log('== new project: never overwrites ==')
  dialog = await openDialog(page, /Start a brand-new project/)
  await dialog.getByLabel('What’s it called?').fill('Cookie Jar')
  await answerPicker(app, parent)
  await dialog.getByRole('button', { name: 'Choose…' }).click()
  await dialog.getByTestId('chosen-folder').filter({ hasText: parent }).waitFor()
  await dialog.getByRole('button', { name: 'Next' }).click()
  const overwriteError = await dialog.getByRole('alert').innerText()
  log(`  Biscuit says: ${overwriteError}`)
  assert.match(overwriteError, /already a folder called “Cookie Jar”/)
  await shot(page, 'new-4-friendly-error')
  await closeDialog(page)

  log('== add existing project ==')
  dialog = await openDialog(page, /Add a project I already have/)
  await answerPicker(app, existing)
  await dialog.getByRole('button', { name: 'Choose…' }).click()
  await dialog.getByTestId('chosen-folder').filter({ hasText: existing }).waitFor()
  assert.equal(await dialog.getByLabel('What should we call it?').inputValue(), 'Secret Garden', 'name comes from the folder')
  await pickLook(dialog, 'Mint', 'Heart')
  await shot(page, 'new-5-add-existing')
  await dialog.getByRole('button', { name: 'Add to my shelf' }).click()
  await page.getByRole('button', { name: 'Open Secret Garden' }).waitFor()
  assert.deepEqual(contentsOf(existing), existingBefore, 'adding a project never changes its contents')
  log('  added, and its contents are unchanged')

  log('== no duplicates ==')
  dialog = await openDialog(page, /Add a project I already have/)
  await answerPicker(app, existing)
  await dialog.getByRole('button', { name: 'Choose…' }).click()
  await dialog.getByTestId('chosen-folder').filter({ hasText: existing }).waitFor()
  await dialog.getByRole('button', { name: 'Add to my shelf' }).click()
  const duplicateError = await dialog.getByRole('alert').innerText()
  log(`  Biscuit says: ${duplicateError}`)
  assert.match(duplicateError, /already on your shelf as “Secret Garden”/)
  await closeDialog(page)

  log('== only folders picked in the folder window are accepted ==')
  const sneaky = await page.evaluate(() =>
    window.workshop.addProject({ name: 'Sneaky', folder: 'C:\\Windows', color: 'blue', icon: 'star' }),
  )
  log(`  page tried to add C:\\Windows -> ${JSON.stringify(sneaky)}`)
  assert.equal(sneaky.ok, false)

  log('== saved in the workshop’s own data ==')
  const saved = JSON.parse(readFileSync(path.join(dataDir, 'projects.json'), 'utf8')).projects
  log(`  projects.json: ${saved.map((p) => `${p.name} (${p.color}/${p.icon})`).join(', ')}`)
  assert.deepEqual(saved.map((p) => p.name), ['Bakery', 'Garden', 'Cookie Jar', 'Secret Garden'])

  log('== more projects, more shelves ==')
  await page.mouse.move(0, 0)
  const shelves = await page.evaluate(measureShelves)
  log(`  shelves: ${shelves.map((s) => `${s.folders} folders${s.resting ? ' resting' : ' FLOATING'}`).join(' | ')}`)
  assert.deepEqual(shelves.map((s) => s.folders), [3, 2])
  assert.ok(shelves.every((s) => s.resting))
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  assert.equal(sideways, false, 'no sideways scrolling')
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(300)
  await shot(page, 'home-4-more-projects')
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(300)
  const tagsClearFloor = await page.evaluate(() => {
    const floorTop = document.querySelector('.floor').getBoundingClientRect().top - 12 // its honey trim
    return [...document.querySelectorAll('.folder__tag')].every((tag) => tag.getBoundingClientRect().bottom < floorTop)
  })
  assert.ok(tagsClearFloor, 'name tags on the last shelf hang above the floor, not on it')
  await shot(page, 'home-5-second-shelf')

  log('== each project opens its own chat ==')
  await page.getByRole('button', { name: 'Open Cookie Jar' }).click()
  await page.getByRole('heading', { name: 'Cookie Jar' }).waitFor()
  await page.getByTestId('notebook-empty').waitFor()
  assert.equal(await page.getByTestId('puppy-message').count(), 0)
  await shot(page, 'chat-4-cookie-jar')
  await page.getByRole('button', { name: '← All projects' }).click()
  await page.getByRole('button', { name: 'Open Bakery' }).click()
  await page.getByRole('heading', { name: 'Bakery' }).waitFor()
  if (expectedChats > 0) await page.getByTestId('chat-card').first().waitFor()
  const bakeryChats = await page.getByTestId('chat-card').count()
  log(`  Cookie Jar has no chats yet; Bakery still has its ${bakeryChats} saved chats`)
  assert.equal(bakeryChats, expectedChats)
  if (expectedChats > 0) assert.ok((await page.getByTestId('puppy-message').count()) >= 1, 'and its chat is showing')

  log('== trust: a folder she creates is trusted, one that already existed is asked about once ==')
  const trustOf = (name) => page.evaluate((id) => window.workshop.trustStatus(id).then((answer) => answer.state), saved.find((p) => p.name === name).id)
  const prompt = page.getByTestId('trust-prompt')
  assert.equal(await trustOf('Cookie Jar'), 'trusted', 'created here: trusted without asking')
  assert.equal(await trustOf('Secret Garden'), 'undecided', 'added from where it already was: not decided yet')
  await prompt.waitFor() // Bakery is open: its folder was there before the Workshop
  await shot(page, 'trust-1-prompt')
  await page.getByTestId('trust-yes').click()
  await prompt.waitFor({ state: 'detached' })
  assert.equal(await trustOf('Bakery'), 'trusted')
  log('  Bakery: asked, said yes, trusted')

  await page.getByRole('button', { name: '← All projects' }).click()
  await page.getByRole('button', { name: 'Open Secret Garden' }).click()
  await prompt.waitFor()
  await page.getByTestId('trust-no').click()
  await prompt.waitFor({ state: 'detached' })
  assert.equal(await trustOf('Secret Garden'), 'declined')
  log('  Secret Garden: asked, said no, kept untrusted')

  await page.getByRole('button', { name: '← All projects' }).click()
  await page.getByRole('button', { name: 'Open Secret Garden' }).click()
  await page.getByRole('heading', { name: 'Secret Garden' }).waitFor()
  await page.waitForTimeout(1500) // long enough for Code Puppy to answer, if it were going to ask
  assert.equal(await prompt.count(), 0, 'her answer is kept: not asked again')
  assert.equal(await trustOf('Secret Garden'), 'declined', 'and a no stays a no')
  assert.deepEqual(contentsOf(existing), existingBefore, 'answering never changes the folder')
  log('  asked once only; the folder is untouched')
}
