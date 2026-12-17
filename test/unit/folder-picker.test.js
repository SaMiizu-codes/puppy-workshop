import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FolderPicker } from '../../src/main/folder-picker.js'

const pickerReturning = (result, calls = []) =>
  new FolderPicker({
    window: 'win',
    defaultPath: 'C:\\Docs',
    showOpenDialog: async (...args) => {
      calls.push(args)
      return result
    },
  })

test('remembers only folders really chosen in the picker', async () => {
  const picker = pickerReturning({ canceled: false, filePaths: ['C:\\Projects\\Cookie Jar'] })
  assert.equal(picker.wasChosen('C:\\Projects\\Cookie Jar'), false)
  assert.deepEqual(await picker.pick('existing'), { folder: 'C:\\Projects\\Cookie Jar', name: 'Cookie Jar' })
  assert.equal(picker.wasChosen('c:\\projects\\cookie jar\\'), true)
  assert.equal(picker.wasChosen('C:\\Windows'), false)
  assert.equal(picker.wasChosen(undefined), false)
})

test('cancelling picks nothing', async () => {
  const picker = pickerReturning({ canceled: true, filePaths: [] })
  assert.equal(await picker.pick('create'), null)
})

test('asks for folders only, with a friendly title', async () => {
  const calls = []
  await pickerReturning({ canceled: true, filePaths: [] }, calls).pick('create')
  const [window, options] = calls[0]
  assert.equal(window, 'win')
  assert.deepEqual(options.properties, ['openDirectory', 'dontAddToRecent'])
  assert.match(options.title, /new project folder/)
})

test('refuses unknown purposes', async () => {
  await assert.rejects(pickerReturning({}).pick('format-c'), TypeError)
})
