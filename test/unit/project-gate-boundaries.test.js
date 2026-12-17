// ProjectGate's boundaries, checked from its source: it can only look and
// read (no writing, deleting, renaming or running programs), it lives in the
// main process only, and only the Workshop's own file explorer and editor use
// it. Neither of those has any route to Code Puppy.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../../src/', import.meta.url))
const GATE = path.join(SRC, 'main', 'project-gate')
const CODE = /\.(c|m)?jsx?$/

const sourcesIn = (folder) =>
  readdirSync(folder, { recursive: true })
    .filter((name) => CODE.test(name))
    .map((name) => ({ file: path.join(folder, name), text: readFileSync(path.join(folder, name), 'utf8') }))
const gateSources = sourcesIn(GATE)
const read = (file) => ({ file, text: readFileSync(file, 'utf8') })
const renderer = (...parts) => path.join(SRC, 'renderer', 'src', ...parts)
/** Just the code: comments gone, and the insides of strings emptied (messages say things like "a link (symlink..."). */
const codeOnly = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s\/\/ .*$/gm, '')
    .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''")

const ALLOWED_MODULES = new Set(['node:fs/promises', 'node:os', 'node:path', 'node:timers/promises'])
const ALLOWED_FS = new Set(['lstat', 'open', 'opendir', 'realpath'])
const BROWSER = path.join(SRC, 'main', 'project-files.js')
const EDITOR = path.join(SRC, 'main', 'files', 'project-editor.js')

test('ProjectGate imports only read-only file functions and harmless modules', () => {
  assert.ok(gateSources.length >= 5)
  for (const { file, text } of gateSources) {
    const name = path.basename(file)
    for (const [, names, from] of text.matchAll(/^import\s+(.+?)\s+from\s+'([^']+)'/gm)) {
      if (from.startsWith('./')) continue
      assert.ok(ALLOWED_MODULES.has(from), `${name} imports ${from}`)
      if (from === 'node:fs/promises') {
        const imported = names.replace(/[{}]/g, '').split(',').map((part) => part.trim().split(/\s+as\s+/)[0])
        for (const fn of imported) assert.ok(ALLOWED_FS.has(fn), `${name} imports ${fn} from node:fs/promises`)
      }
    }
  }
})

test('ProjectGate and the file browser have no way to write, delete, rename or run anything', () => {
  const forbidden = [
    /\brequire\s*\(/, /\bimport\s*\(/, /child_process|node:fs'|'fs'|electron/, /process\.binding|process\.dlopen/,
    /\b(writeFile|appendFile|unlink|rmdir|rm|rename|copyFile|cp|mkdir|mkdtemp|symlink|link|truncate|chmod|chown|utimes|lutimes)\s*\(/,
    /\.write\w*\s*\(/, /\b(spawn|execFile|execSync|fork|exec)\s*\(/, /\beval\s*\(|new Function/,
  ]
  for (const { file, text } of [...gateSources, read(BROWSER)]) {
    const code = codeOnly(text)
    assert.match(code, /\bexport (const|class|function)\b/, 'sanity: real code is still there after stripping')
    for (const pattern of forbidden) assert.doesNotMatch(code, pattern, `${path.basename(file)}: ${pattern}`)
  }
})

test('ProjectGate is main-process only: the window, preload and shared code never import it', () => {
  for (const area of ['renderer', 'preload', 'shared']) {
    for (const { file, text } of sourcesIn(path.join(SRC, area))) {
      assert.doesNotMatch(text, /project-gate/, path.relative(SRC, file))
    }
  }
})

const mainFilesImporting = (pattern) =>
  sourcesIn(path.join(SRC, 'main'))
    .filter(({ file }) => !file.startsWith(GATE))
    .filter(({ text }) => pattern.test(text))
    .map(({ file }) => path.relative(SRC, file))
    .sort()

test('only the Files tab and its editor open ProjectGate', () => {
  assert.deepEqual(mainFilesImporting(/from\s+'[^']*project-gate\/project-gate\.js'/), [
    path.join('main', 'files', 'project-editor.js'),
    path.join('main', 'project-files.js'),
  ])
})

/** Every source file under src/ that imports the module at `target` (relative imports resolved). */
const importersOf = (target) =>
  sourcesIn(SRC)
    .filter(({ file, text }) =>
      [...text.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+'(\.[^']+)'/gm)].some(([, from]) => path.resolve(path.dirname(file), from) === target),
    )
    .map(({ file }) => path.relative(SRC, file))
    .sort()

test('the editor is on a path of its own: it never reaches Code Puppy or the chat', () => {
  const editorSide = [read(EDITOR), read(path.join(SRC, 'main', 'files', 'text-format.js')), read(renderer('editor-view.js')), ...sourcesIn(renderer('components', 'editor'))]
  for (const { file, text } of editorSide) {
    const where = path.relative(SRC, file)
    for (const [, from] of text.matchAll(/^import\s+.+?\s+from\s+'([^']+)'/gm)) {
      if (from === '../PuppyFace.jsx') continue // only the mascot's drawing
      assert.doesNotMatch(from, /engine|puppy|conversations|chat/i, `${where} imports ${from}`)
    }
    assert.doesNotMatch(codeOnly(text), /sendMessage|console\.|child_process|electron/, where)
  }
  assert.deepEqual(importersOf(EDITOR), [path.join('main', 'index.js')], 'only built at start-up, then reached through its own IPC')
})

test('everything else in project-gate/ is plain rules: only the gate itself touches the disk', () => {
  for (const { file, text } of gateSources.filter(({ file }) => path.basename(file) !== 'project-gate.js')) {
    for (const [, from] of text.matchAll(/^import\s+.+?\s+from\s+'([^']+)'/gm)) {
      assert.match(from, /^(node:path|\.\/[\w-]+\.js)$/, `${path.basename(file)} imports ${from}`)
    }
  }
})

/** The window.workshop calls made by the sources in `folder`. */
const puppyCallsIn = (folder) => {
  const called = new Set()
  for (const { text } of sourcesIn(folder)) {
    for (const [, name] of text.matchAll(/window\.workshop\.(\w+)/g)) called.add(name)
  }
  return [...called].sort()
}

test('the Files tab can only list and manage files; the editor only edits', () => {
  assert.deepEqual(puppyCallsIn(renderer('components', 'files')), ['editorCreate', 'editorDelete', 'editorMove', 'listProjectFolder'])
  assert.deepEqual(puppyCallsIn(renderer('components', 'editor')), ['editorCheck', 'editorOpen', 'editorSave'])
})

test('the file browser and editor are only wired to the window; the engine side never touches project files', () => {
  assert.deepEqual(mainFilesImporting(/from\s+'[^']*project-files/), [path.join('main', 'index.js')])
  assert.doesNotMatch(read(BROWSER).text, /from\s+'[^']*(engine|puppy|conversations|chat-index|activity)/, 'no route from browsing to Code Puppy')
  for (const { file, text } of [...sourcesIn(path.join(SRC, 'main', 'engine')), read(path.join(SRC, 'main', 'conversations.js'))]) {
    assert.doesNotMatch(text, /project-files|project-gate|ProjectFiles|ProjectGate|project-editor/, path.relative(SRC, file))
  }
})
