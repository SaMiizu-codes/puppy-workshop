// Secret and personal-information audit of a folder (the public repository, or
// any checkout). No dependencies. Exit code 1 if anything is found.
//
//   node scripts/public/audit.js [folder] [--allow <file-glob-prefix>]...
//
// It looks for: credentials (API keys, tokens, private keys, Bearer tokens, JWTs),
// personal names and Windows user folders, e-mail addresses, and machine-specific
// absolute paths. Matches are shown shortened, never in full.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SKIP_DIRS = new Set(['.git', 'node_modules', 'out', 'release', 'release-rehearsal', 'test-results', 'dist', '__pycache__'])
const BINARY = /\.(png|ico|icns|jpg|jpeg|gif|webp|exe|dll|asar|pak|dat|bin|zip|7z|woff2?|ttf|otf|blockmap)$/i

/** [kind, regex, why] */
/** Files where a rule is knowingly not applied: the audit's own rules name what they look for, and the lock file and notices carry the public e-mail addresses of package authors. */
const EXEMPT = { 'scripts/public/audit.js': ['personal-name'], 'package-lock.json': ['email'], 'THIRD_PARTY_NOTICES.md': ['email'] }

export const RULES = Object.freeze([
  ['secret', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/, 'an API key'],
  ['secret', /\bgh[pousr]_[A-Za-z0-9]{30,}/, 'a GitHub token'],
  ['secret', /\bgithub_pat_[A-Za-z0-9_]{30,}/, 'a GitHub token'],
  ['secret', /\bAKIA[0-9A-Z]{16}\b/, 'an AWS access key'],
  ['secret', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/, 'a private key'],
  ['secret', /\bxox[baprs]-[A-Za-z0-9-]{10,}/, 'a Slack token'],
  ['secret', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'a JWT'],
  ['secret', /\bBearer\s+[A-Za-z0-9._~+/-]{25,}/, 'a Bearer token'],
  ['secret', /\b(?:api[_-]?key|secret|token|password|passwd)\b\s*[:=]\s*['"][^'"\s]{16,}['"]/i, 'a hard-coded credential'],
  ['personal-name', /\b(?:Roux|Samii|SaMiizu|SAMIIZ)\b/i, 'a personal name (or a Windows short name made from it)'],
  ['personal-path', /[A-Za-z]:\\Users\\(?!Example\b|Public\b|Default\b|<|%|\.\.\.|\*|\{|\$|user\b|username\b|you\b|me\b)[A-Za-z0-9_.-]+/i, 'a Windows user folder'],
  ['personal-path', /\/Users\/(?!Example\b|me\b|<|user\b|\$)[A-Za-z0-9_.-]+\//, 'a macOS user folder'],
  ['email', /\b[A-Za-z0-9._%+-]+@(?!example\.(?:com|org|net|invalid)\b|evil\.com\b|users\.noreply\.github\.com\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/, 'an e-mail address'],
])

function* walk(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name)
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walk(full)
    } else if (!BINARY.test(entry.name)) {
      yield full
    }
  }
}

/**
 * The GitHub user a folder declares as its owner (package.json `repository`, else `homepage`), or null. That one name is public
 * by choice (it is in the repository's address), so it is not a "personal name" there; the private repository declares none.
 */
export function declaredOwner(root) {
  try {
    const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
    const url = (typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url) ?? pkg.homepage ?? ''
    return /github\.com[/:]([A-Za-z0-9-]+)\//.exec(url)?.[1] ?? null
  } catch {
    return null
  }
}

/** { file, line, kind, why, excerpt }[] for every finding under `root` (files under an `allow` prefix are skipped). */
export function audit(root, { allow = [] } = {}) {
  const owner = declaredOwner(root)
  const ownerName = owner ? new RegExp(owner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi') : null
  const found = []
  for (const file of walk(root)) {
    const relative = path.relative(root, file).replace(/\\/g, '/')
    if (allow.some((prefix) => relative.startsWith(prefix))) continue
    if (statSync(file).size > 2_000_000) continue
    const lines = readFileSync(file, 'utf8').split(/\r?\n/)
    lines.forEach((text, index) => {
      for (const [kind, rule, why] of RULES) {
        if (EXEMPT[relative]?.includes(kind)) continue
        const match = rule.exec(kind === 'personal-name' && ownerName ? text.replace(ownerName, ' ') : text)
        if (match) found.push({ file: relative, line: index + 1, kind, why, excerpt: `${match[0].slice(0, 6)}\u2026 (${match[0].length} chars)` })
      }
    })
  }
  return found
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const allow = args.flatMap((arg, i) => (arg === '--allow' ? [args[i + 1]] : []))
  const root = path.resolve(args.find((arg, i) => !arg.startsWith('--') && args[i - 1] !== '--allow') ?? '.')
  const found = audit(root, { allow })
  for (const finding of found) console.log(`${finding.file}:${finding.line}  ${finding.kind}: ${finding.why} ${finding.excerpt}`)
  console.log(found.length ? `\n${found.length} finding(s) in ${root}` : `Clean: no secrets or personal information found in ${root}`)
  process.exitCode = found.length ? 1 : 0
}
