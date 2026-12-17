// The accent chips are pastel in both themes, so their words must be dark and readable in both (WCAG AAA, 7:1).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = (name) => readFileSync(new URL(`../../src/renderer/src/${name}`, import.meta.url), 'utf8')
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

test('every accent chip has dark text with at least 7:1 contrast, and the dark theme does not recolour them', () => {
  const native = css('native.css')
  const text = /\.first-launch__accent \{[^}]*?\bcolor: (#[0-9a-f]{6})/i.exec(native)?.[1]
  assert.ok(text, 'the chips set their own text colour')
  const chips = [...native.matchAll(/\.first-launch__accent--(\w+) \{ background: (#[0-9a-f]{6}); \}/gi)].map((m) => [m[1], m[2]])
  assert.deepEqual(chips.map(([name]) => name), ['periwinkle', 'mint', 'rose', 'peach'])
  for (const [name, background] of chips) assert.ok(contrast(text, background) >= 7, `${name}: ${contrast(text, background).toFixed(1)}:1`)
  assert.doesNotMatch(css('theme-dark.css'), /first-launch__accent/, 'nothing in the dark theme can turn the text light again')
})
