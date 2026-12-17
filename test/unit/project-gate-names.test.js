// ProjectGate step 1 + 2: path and name rules, checked before the disk is touched.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkName, checkRelativePath, MAX_DEPTH, skeleton } from '../../src/main/project-gate/path-rules.js'
import { Blocked } from '../../src/main/project-gate/refusals.js'
import { protectedFolderIn } from '../../src/main/project-gate/sensitive-names.js'

const codeFor = (relativePath) => checkRelativePath(relativePath)?.code ?? null

test('ordinary project paths pass, spaces, apostrophes and accents included', () => {
  for (const ok of ['README.md', 'src/App.jsx', "docs/Biscuit's notes.md", 'src/café/menu.txt', 'a/b/c/d.e.f.js', '.gitignore', 'x', 'é']) {
    assert.equal(checkRelativePath(ok), null, ok)
  }
})

test('traversal, absolute, drive, UNC and special Windows prefixes are refused', () => {
  const cases = [
    '..', '../x.txt', 'src/../../x.txt', 'src/./App.jsx', './App.jsx',
    "../Biscuit's Project-evil/secret.txt",
    '/etc/passwd', '\\Windows\\win.ini', 'C:\\Windows\\win.ini', 'C:/Windows/win.ini', 'c:secret.txt',
    '\\\\server\\share\\x', '//server/share/x', '\\\\?\\C:\\x', '\\\\.\\C:\\x', '//?/C:/x', '//./PhysicalDrive0',
    '\\??\\C:\\x', 'src\\App.jsx', 'src/', '/src', 'src//App.jsx', '',
  ]
  for (const bad of cases) assert.equal(codeFor(bad), Blocked.INVALID_PATH, JSON.stringify(bad))
})

test('alternate data streams and Windows-invalid characters are refused', () => {
  for (const bad of ['README.md:hidden', 'README.md::$DATA', 'src:stream/App.jsx', '.git::$INDEX_ALLOCATION/config', 'a<b', 'a>b', 'a"b', 'a|b', 'a?b', 'a*b']) {
    assert.equal(codeFor(bad), Blocked.INVALID_PATH, bad)
  }
})

test('trailing dots and spaces (which Windows silently drops) are refused', () => {
  for (const bad of ['App.jsx.', 'App.jsx ', 'src./App.jsx', 'src /App.jsx', '...', '.env.', 'secrets.txt. . .', ' leading.txt']) {
    assert.equal(codeFor(bad), Blocked.INVALID_PATH, JSON.stringify(bad))
  }
})

test('Windows device names are refused, with or without extensions and in any case', () => {
  for (const bad of ['CON', 'con', 'nul.txt', 'src/COM1.js', 'Lpt9.log', 'AUX .txt', 'PRN.tar.gz', 'COM\u00b9', 'LPT\u00b3.txt', 'conin$', 'CONOUT$', 'clock$']) {
    assert.equal(codeFor(bad), Blocked.DEVICE_NAME, bad)
  }
  for (const ok of ['console.js', 'icon.png', 'com10.txt', 'null.js', 'auxiliary.md']) assert.equal(codeFor(ok), null, ok)
})

test('invisible, text-direction and look-alike characters in names are refused', () => {
  const cases = {
    'Cyrillic i in .git': '.g\u0456t/config',
    'Cyrillic e in .env': '.\u0435nv',
    'Greek o in node_modules': 'n\u03bfde_modules/x.js',
    'full-width node_modules': '\uff4e\uff4f\uff44\uff45_\uff4d\uff4f\uff44\uff55\uff4c\uff45\uff53/x.js',
    'zero-width space': 'src/App\u200b.jsx',
    'right-to-left override': 'src/gpj.\u202eexe',
    'byte-order mark': '\ufeffREADME.md',
    'no-break space': 'my\u00a0file.txt',
    'tab': 'a\tb.txt',
    'NUL': 'a\u0000b.txt',
    'Hangul filler': 'a\u3164.txt',
    'line separator': 'a\u2028b',
  }
  for (const [what, bad] of Object.entries(cases)) assert.equal(codeFor(bad), Blocked.LOOKALIKE_NAME, what)
})

test('pure-Cyrillic look-alikes are not refused as names but still match protected names', () => {
  const allCyrillicSsh = '.\u0455\u0455\u04bb' // looks like ".ssh"
  assert.equal(checkName(allCyrillicSsh), null)
  assert.equal(skeleton(allCyrillicSsh), '.ssh')
  assert.equal(protectedFolderIn([allCyrillicSsh, 'id_rsa'])?.code, Blocked.SENSITIVE)
})

test('paths that are too deep or too long are refused', () => {
  assert.equal(codeFor(Array(MAX_DEPTH + 1).fill('a').join('/')), Blocked.INVALID_PATH)
  assert.equal(codeFor(Array(MAX_DEPTH).fill('a').join('/')), null)
  assert.equal(codeFor('a'.repeat(256)), Blocked.INVALID_PATH)
  assert.equal(codeFor(`${'abcd/'.repeat(250)}x`), Blocked.INVALID_PATH)
  for (const notAString of [undefined, null, 42, ['src'], { path: 'x' }]) assert.equal(codeFor(notAString), Blocked.INVALID_PATH)
})

test('Electron archives (.asar) are refused: Electron would open them as folders', () => {
  assert.equal(codeFor('vendor/app.asar/index.js'), Blocked.INVALID_PATH)
  assert.equal(codeFor('app.ASAR'), Blocked.INVALID_PATH)
})

test('a project can never live inside a protected folder; ordinary names are fine', () => {
  for (const names of [['.git'], ['repo', '.Git'], ['.ssh'], ['.aws'], ['.code_puppy', 'x'], ['.gnupg'], ['.docker'], ['.kube'], ['.azure'], ['.svn'], ['.hg']]) {
    assert.equal(protectedFolderIn(names)?.code, Blocked.SENSITIVE, names.join('/'))
  }
  for (const names of [['.github'], ['.env'], ['node_modules'], ['secrets'], ['Documents', 'Bakery']]) {
    assert.equal(protectedFolderIn(names), null, names.join('/'))
  }
  assert.doesNotMatch(protectedFolderIn(['C:', '.git']).reason, /[A-Za-z]:\\/, 'never a full path')
})

test('protected folders are found in a project folder\u2019s own location too', () => {
  assert.equal(protectedFolderIn(['Users', 'Alex', '.code_puppy', 'proj'])?.code, Blocked.SENSITIVE)
  assert.equal(protectedFolderIn(['Users', 'Alex', 'Documents', 'Bakery']), null)
  assert.equal(protectedFolderIn(['Users', 'Alex', 'Documents', 'my-secrets-app']), null, 'only protected folders, not name words')
})
