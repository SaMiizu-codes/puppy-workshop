// Dependency and licence review. Works out which third-party packages end up
// inside the app (the runtime closure of the packages the window and the main
// process import, which the build bundles into out/), checks every licence
// against an allowlist, and writes THIRD_PARTY_NOTICES.md with the licence
// text of each. Electron and Chromium ship their own LICENSE files in the
// installer (LICENSE.electron.txt, LICENSES.chromium.html).
//
//   node scripts/public/licenses.js            check + print a summary (exit 1 on a licence not on the allowlist)
//   node scripts/public/licenses.js --write    also (re)write THIRD_PARTY_NOTICES.md
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const ALLOWED = new Set(['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD', 'CC0-1.0', 'BlueOak-1.0.0', 'Unlicense', 'MIT-0'])
/** What the app itself imports at run time (everything else in package.json is a build or test tool). */
const ROOTS = ['react', 'react-dom', 'react-markdown', 'remark-gfm']
const ROOT_SCOPES = ['@codemirror', '@lezer']

const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
const pkgFolder = (name) => path.join(ROOT, 'node_modules', ...name.split('/'))

function allPackagesIn(scope) {
  const folder = path.join(ROOT, 'node_modules', scope)
  return existsSync(folder) ? readdirSync(folder).map((name) => `${scope}/${name}`) : []
}

/** The runtime closure: the roots and everything they depend on. */
export function closure() {
  const seen = new Map()
  const visit = (name) => {
    if (seen.has(name) || !existsSync(path.join(pkgFolder(name), 'package.json'))) return
    const pkg = read(path.join(pkgFolder(name), 'package.json'))
    seen.set(name, pkg)
    for (const dependency of Object.keys(pkg.dependencies ?? {})) visit(dependency)
  }
  for (const name of [...ROOTS, ...ROOT_SCOPES.flatMap(allPackagesIn)]) visit(name)
  return [...seen.entries()].sort(([a], [b]) => a.localeCompare(b))
}

const licenceOf = (pkg) => (typeof pkg.license === 'string' ? pkg.license : pkg.license?.type ?? (pkg.licenses?.[0]?.type ?? 'UNKNOWN'))

function licenceText(name) {
  const folder = pkgFolder(name)
  const file = readdirSync(folder).find((entry) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(entry))
  return file ? readFileSync(path.join(folder, file), 'utf8').trim() : null
}

export function review() {
  const packages = closure().map(([name, pkg]) => ({ name, version: pkg.version, license: licenceOf(pkg), text: licenceText(name), homepage: pkg.homepage ?? pkg.repository?.url ?? '' }))
  const refused = packages.filter((p) => !ALLOWED.has(p.license))
  return { packages, refused }
}

export function notices(packages) {
  const lines = [
    '# Third-party notices',
    '',
    'This application includes the open-source software below, each under its own licence.',
    'The list is generated from the installed packages (`node scripts/public/licenses.js --write`).',
    '',
    '- **Electron** (MIT) and **Chromium** (BSD-style and other licences) are inside the installer; their full licence texts are installed next to the program as `LICENSE.electron.txt` and `LICENSES.chromium.html`.',
    '- **Code Puppy** (MIT) is **not** part of this application. It is installed separately by the user with `uv tool install code-puppy`, and this application talks to it through its local web interface.',
    '',
    `## Packages bundled in the application (${packages.length})`,
    '',
    '| Package | Version | Licence |',
    '|---|---|---|',
    ...packages.map((p) => `| ${p.name} | ${p.version} | ${p.license} |`),
    '',
    '## Licence texts',
  ]
  const byText = new Map()
  for (const p of packages) {
    const key = p.text ?? `(no licence file shipped; declared ${p.license})`
    byText.set(key, [...(byText.get(key) ?? []), `${p.name}@${p.version}`])
  }
  for (const [text, names] of byText) lines.push('', `### ${names.length > 6 ? `${names.slice(0, 6).join(', ')} and ${names.length - 6} more` : names.join(', ')}`, '', '```', text, '```')
  return `${lines.join('\n')}\n`
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { packages, refused } = review()
  const counts = {}
  for (const p of packages) counts[p.license] = (counts[p.license] ?? 0) + 1
  console.log(`${packages.length} bundled packages. Licences: ${Object.entries(counts).map(([name, n]) => `${name} x${n}`).join(', ')}`)
  for (const p of refused) console.log(`NOT ON THE ALLOWLIST: ${p.name}@${p.version} (${p.license})`)
  if (process.argv.includes('--write')) {
    writeFileSync(path.join(ROOT, 'THIRD_PARTY_NOTICES.md'), notices(packages))
    console.log('wrote THIRD_PARTY_NOTICES.md')
  }
  process.exitCode = refused.length ? 1 : 0
}
