// Alex's editor: its plain helpers (paths, languages, files named in chat).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answerOf, fileReferenceOf, folderOf, isWithin, languageOf, movedPath, nameOf } from '../../src/renderer/src/editor-view.js'

test('paths split into folder and name, and moves carry everything inside along', () => {
  assert.equal(nameOf('src/parts/App.jsx'), 'App.jsx')
  assert.equal(folderOf('src/parts/App.jsx'), 'src/parts')
  assert.equal(folderOf('README.md'), '')
  assert.equal(isWithin('src/App.jsx', 'SRC'), true, 'Windows: capitals don\u2019t matter')
  assert.equal(isWithin('srcs/App.jsx', 'src'), false, 'a longer name is not inside')
  assert.equal(movedPath('src/parts/App.jsx', 'src', 'lib'), 'lib/parts/App.jsx')
  assert.equal(movedPath('src/App.jsx', 'src/App.jsx', 'src/Main.jsx'), 'src/Main.jsx')
  assert.equal(movedPath('docs/a.md', 'src', 'lib'), null)
})

test('each file ending gets its colours; anything else is plain text', () => {
  const cases = { 'a.js': 'javascript', 'a.MJS': 'javascript', 'a.jsx': 'jsx', 'a.ts': 'typescript', 'a.tsx': 'tsx' }
  Object.assign(cases, { 'a.json': 'json', 'README.md': 'markdown', 'a.css': 'css', 'a.html': 'html', 'a.py': 'python', 'a.sql': 'sql' })
  for (const [file, language] of Object.entries(cases)) assert.equal(languageOf(file), language, file)
  for (const file of ['notes.txt', 'Makefile', '.env', 'src/.gitignore', 'archive.tar.gz']) assert.equal(languageOf(file), null, file)
})

test('files Biscuit names in a reply open at their line; code that only looks a bit like a file does not', () => {
  assert.deepEqual(fileReferenceOf('src/App.jsx'), { path: 'src/App.jsx', line: 0 })
  assert.deepEqual(fileReferenceOf('src/App.jsx:42'), { path: 'src/App.jsx', line: 42 })
  assert.deepEqual(fileReferenceOf('./src/App.jsx:42:7'), { path: 'src/App.jsx', line: 42 })
  assert.deepEqual(fileReferenceOf('src\\main\\index.js:3'), { path: 'src/main/index.js', line: 3 })
  assert.deepEqual(fileReferenceOf('package.json'), { path: 'package.json', line: 0 })
  assert.deepEqual(fileReferenceOf('.env'), null, 'a bare ending is not a name')
  for (const code of ['console.log', 'npm run build', 'user.name.first', 'useState()', 'http://x.io/a.js', '../secret.js', 'src/../../a.js', 'x.js:', '']) {
    assert.equal(fileReferenceOf(code), null, code)
  }
})

test('a full path counts only inside the project folder', () => {
  const folder = 'C:\\Users\\Alex\\Cookies'
  assert.deepEqual(fileReferenceOf('C:\\Users\\Alex\\Cookies\\src\\App.jsx:9', folder), { path: 'src/App.jsx', line: 9 })
  assert.deepEqual(fileReferenceOf('c:/users/alex/cookies/README.md', folder), { path: 'README.md', line: 0 })
  assert.equal(fileReferenceOf('C:\\Users\\Alex\\CookiesToo\\a.js', folder), null, 'a neighbour with a longer name')
  assert.equal(fileReferenceOf('C:\\Windows\\win.ini', folder), null)
  assert.equal(fileReferenceOf('C:\\Users\\Alex\\Cookies\\src\\App.jsx'), null, 'no project, no full paths')
})

test('main-process answers unwrap into the answer, or an Error with friendly words', async () => {
  assert.deepEqual(await answerOf(async () => ({ ok: true, file: 1 })), { ok: true, file: 1 })
  await assert.rejects(answerOf(async () => ({ ok: false, message: 'That name is taken.' })), { message: 'That name is taken.' })
  await assert.rejects(answerOf(async () => undefined), { message: /went wrong/ })
  await assert.rejects(
    answerOf(async () => {
      throw new Error('C:\\secret\\path EBUSY')
    }),
    (error) => /went wrong/.test(error.message) && !/secret/.test(error.message),
    'raw errors never reach the window\u2019s words',
  )
})
