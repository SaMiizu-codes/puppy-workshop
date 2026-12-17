// The Workshop's editor in main (src/main/files/project-editor.js, text-format.js):
// files come back byte for byte as they were (BOM, CRLF), saves never
// overwrite changes made elsewhere, nothing goes through links or outside
// the project, and deletes ask first and go to the bin.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { EditorError, ProjectEditor } from '../../src/main/files/project-editor.js'
import { bytesOf, MAX_EDIT_BYTES, textOf } from '../../src/main/files/text-format.js'
import { disposableProject } from '../helpers/disposable-project.js'

const BOM = [0xef, 0xbb, 0xbf]

test('text comes in as plain lines and goes back with the file\u2019s own line endings and BOM', () => {
  const crlf = Buffer.from([...BOM, ...Buffer.from('one\r\ntwo\r\n')])
  const opened = textOf(crlf)
  assert.deepEqual(opened, { text: 'one\ntwo\n', eol: '\r\n', bom: true, mixed: false })
  assert.deepEqual(bytesOf(opened.text, opened), crlf, 'byte for byte')
  assert.deepEqual(textOf(Buffer.from('a\nb\n')), { text: 'a\nb\n', eol: '\n', bom: false, mixed: false })
  const mixed = textOf(Buffer.from('a\r\nb\r\nc\n'))
  assert.deepEqual([mixed.eol, mixed.mixed], ['\r\n', true], 'mostly CRLF: saved as CRLF')
  assert.equal(bytesOf('x\r\ny\n', { eol: '\n', bom: false }).toString(), 'x\ny\n', 'pasted CRLF follows the file')
  assert.match(textOf(Buffer.from([0xff, 0xfe, 0x41, 0])).refused.reason, /UTF-16/)
  assert.ok(textOf(Buffer.from([0x89, 0x50, 0, 1])).refused)
})

function setUp({ confirm = true } = {}) {
  const place = disposableProject()
  const project = { id: 'jar', name: 'Cookie Jar', path: place.project }
  const projects = { get: (id) => (id === 'jar' ? project : null) }
  const trashed = []
  const asked = []
  const editor = new ProjectEditor({
    projects,
    trash: async (full) => trashed.push(full),
    confirmDelete: async (shown, relative) => (asked.push([shown.name, relative]), confirm),
  })
  return { place, editor, trashed, asked }
}

async function withEditor(options, run) {
  const setup = setUp(options)
  try {
    await run(setup)
  } finally {
    setup.place.cleanup()
  }
}

test('open and save keep the file exactly as it was, apart from the edit', async () => {
  await withEditor({}, async ({ place, editor }) => {
    place.put('notes.md', Buffer.from([...BOM, ...Buffer.from('# Notes\r\nhi\r\n')]))
    const file = await editor.open('jar', 'notes.md')
    assert.deepEqual([file.text, file.eol, file.bom], ['# Notes\nhi\n', '\r\n', true])
    const saved = await editor.save('jar', 'notes.md', '# Notes\nhello\n', file)
    assert.equal(saved.saved, true)
    assert.deepEqual([...readFileSync(place.at('notes.md'))], [...BOM, ...Buffer.from('# Notes\r\nhello\r\n')])
    assert.equal((await editor.check('jar', 'notes.md', saved.version)).state, 'same')
  })
})

test('a file changed or deleted elsewhere is never overwritten without asking; "Keep mine" saves anyway', async () => {
  await withEditor({}, async ({ place, editor }) => {
    const file = await editor.open('jar', 'README.md')
    writeFileSync(place.at('README.md'), 'changed by someone else\n')
    assert.equal((await editor.check('jar', 'README.md', file.version)).state, 'changed')
    assert.deepEqual(await editor.save('jar', 'README.md', 'mine\n', file), { saved: false, conflict: 'changed' })
    assert.equal(readFileSync(place.at('README.md'), 'utf8'), 'changed by someone else\n')
    const forced = await editor.save('jar', 'README.md', 'mine\n', { ...file, version: null })
    assert.equal(forced.saved, true)
    assert.equal(readFileSync(place.at('README.md'), 'utf8'), 'mine\n')
  })
})

test('private files open for Alex (privacy is only about Biscuit), but links, outside paths and big files do not', async () => {
  await withEditor({ marks: ['src'] }, async ({ place, editor }) => {
    place.put('.env', 'KEY=1\n')
    assert.equal((await editor.open('jar', '.env')).text, 'KEY=1\n')
    assert.equal((await editor.open('jar', 'src/App.jsx')).path, 'src/App.jsx')
    symlinkSync(place.outside, place.at('shortcut'), 'junction')
    await assert.rejects(editor.open('jar', 'shortcut/hidden.txt'), /link/)
    await assert.rejects(editor.save('jar', 'shortcut/new.txt', 'x', { eol: '\n', bom: false, version: null }), /link/)
    await assert.rejects(editor.open('jar', '../outside.txt'), (error) => error instanceof EditorError && /outside the project/.test(error.message))
    place.put('big.txt', Buffer.alloc(MAX_EDIT_BYTES + 1, 0x61))
    await assert.rejects(editor.open('jar', 'big.txt'), /too big/)
    await assert.rejects(editor.save('jar', 'notes.md', 'a'.repeat(MAX_EDIT_BYTES + 1), { eol: '\n', bom: false, version: null }), /Nothing was saved/)
    place.put('logo.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0]))
    await assert.rejects(editor.open('jar', 'logo.png'), /binary/)
  })
})

test('renames and moves: files and folders, any name (AGENTS.md and .env included), and the project comes back', async () => {
  await withEditor({}, async ({ place, editor }) => {
    place.put('docs/plans.md', 'plans\n')
    place.put('.env', 'KEY=1\n')
    assert.equal((await editor.move('jar', 'src/App.jsx', 'src/Main.jsx')).project.id, 'jar')
    await editor.move('jar', 'docs/plans.md', 'plans.md')
    await editor.move('jar', '.env', 'settings.txt')
    await editor.move('jar', 'plans.md', 'AGENTS.md')
    assert.equal(readFileSync(place.at('AGENTS.md'), 'utf8'), 'plans\n')
    assert.equal(readFileSync(place.at('settings.txt'), 'utf8'), 'KEY=1\n')
    assert.equal(readFileSync(place.at('src/Main.jsx'), 'utf8').length > 0, true)
  })
})

test('deleting asks Windows first and goes to the Recycle Bin', async () => {
  await withEditor({}, async ({ editor, trashed, asked }) => {
    const done = await editor.remove('jar', 'src')
    assert.equal(done.removed, true)
    assert.equal(done.project.id, 'jar')
    assert.deepEqual(asked, [['Cookie Jar', 'src']])
    assert.equal(trashed.length, 1)
    assert.ok(trashed[0].endsWith('src'))
  })
  await withEditor({ confirm: false }, async ({ place, editor, trashed }) => {
    assert.equal((await editor.remove('jar', 'README.md')).removed, false)
    assert.deepEqual(trashed, [])
    assert.equal(readFileSync(place.at('README.md'), 'utf8'), '# Cookie Jar\n')
  })
})

test('new files and folders never replace anything', async () => {
  await withEditor({}, async ({ place, editor }) => {
    await editor.create('jar', 'src/new.js', 'file')
    await editor.create('jar', 'src/parts', 'folder')
    assert.equal(readFileSync(place.at('src/new.js'), 'utf8'), '')
    await assert.rejects(editor.create('jar', 'README.md', 'file'), /already there/)
    await assert.rejects(editor.open('elsewhere', 'README.md'), /isn\u2019t on your shelf/)
  })
})
