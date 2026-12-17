// Comparing Code Puppy version numbers (PEP 440-ish, the forms PyPI gives it:
// 1.0.6, 1.1.0rc1, 1.0.7.dev3, 1.0.6.post1). Only what the update manager
// needs: which of two versions is newer, and whether one is a pre-release.

const PATTERN = /^v?(\d+(?:\.\d+)*)(?:[.-]?(a|b|rc|alpha|beta|c|pre|preview)[.-]?(\d*))?(?:[.-]?(post|rev|r)[.-]?(\d*))?(?:[.-]?(dev)[.-]?(\d*))?(?:\+[\w.]+)?$/i

const PRE_RANK = { a: 0, alpha: 0, b: 1, beta: 1, c: 2, rc: 2, pre: 2, preview: 2 }

/** { release: [1, 0, 6], pre: [rank, n] | null, post: n | null, dev: n | null }, or null when it isn't a version. */
export function parseVersion(text) {
  const match = PATTERN.exec(String(text ?? '').trim())
  if (!match) return null
  const [, release, pre, preNumber, post, postNumber, dev, devNumber] = match
  return {
    release: release.split('.').map(Number),
    pre: pre ? [PRE_RANK[pre.toLowerCase()], Number(preNumber || 0)] : null,
    post: post ? Number(postNumber || 0) : null,
    dev: dev ? Number(devNumber || 0) : null,
  }
}

export const isVersion = (text) => parseVersion(text) !== null

/** Is `text` a pre-release (or development) version? */
export function isPrerelease(text) {
  const parsed = parseVersion(text)
  return Boolean(parsed && (parsed.pre || parsed.dev !== null))
}

function compareLists(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0)
    if (difference) return Math.sign(difference)
  }
  return 0
}

/** -1, 0 or 1, like a sort comparator. Unparseable versions sort first. */
export function compareVersions(left, right) {
  const a = parseVersion(left)
  const b = parseVersion(right)
  if (!a || !b) return a ? 1 : b ? -1 : 0
  const release = compareLists(a.release, b.release)
  if (release) return release
  // dev < pre < (final) < post, as PEP 440 orders them.
  const stage = (v) => (v.pre ? 1 : v.dev !== null && v.post === null ? 0 : 2)
  if (stage(a) !== stage(b)) return Math.sign(stage(a) - stage(b))
  if (a.pre && b.pre) {
    const pre = compareLists(a.pre, b.pre)
    if (pre) return pre
  }
  const post = (a.post ?? -1) - (b.post ?? -1)
  if (post) return Math.sign(post)
  if (a.dev === b.dev) return 0
  if (a.dev === null) return 1 // a final (or post) release comes after its own .devN
  if (b.dev === null) return -1
  return Math.sign(a.dev - b.dev)
}
