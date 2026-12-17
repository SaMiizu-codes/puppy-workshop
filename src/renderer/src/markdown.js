// The rules behind Markdown in the puppy's replies. Pure, so they're easy to test;
// the component that uses them is components/Markdown.jsx.
//
// Safety, in layers:
//   * react-markdown never turns raw HTML into real HTML (it shows as text);
//   * only full http/https links stay clickable (see shared/links.js), and
//     the main process checks them again before opening the default browser;
//   * images are never loaded: no tracking pixels, nothing fetched.
import remarkGfm from 'remark-gfm'
import { externalUrl } from '../../shared/links.js'

/**
 * react-markdown `urlTransform`: keep safe web links, drop every other URL.
 * null removes the attribute entirely (an empty src could make the page
 * fetch itself again).
 */
export function safeUrl(url, key) {
  return key === 'href' ? externalUrl(url) : null
}

// GitHub-flavoured Markdown (tables, ~~strikethrough~~, task lists), as Code Puppy's answers use it.
export const MARKDOWN_OPTIONS = Object.freeze({ urlTransform: safeUrl, skipHtml: false, remarkPlugins: [remarkGfm] })

const FENCE = /^\s{0,3}(```|~~~)/

/**
 * While the puppy is still typing, close a half-written `**bold**` or `code`
 * at the very end, so the formatting appears straight away instead of
 * flashing raw asterisks. Unfinished code blocks need no help (Markdown
 * already treats them as running to the end). Only for display: the saved
 * reply is never changed, and finished replies are left alone.
 */
export function healStreaming(text) {
  if (!text) return text
  const lines = text.split('\n')
  let inFence = false
  let tailStart = 0 // where the last paragraph (outside any code block) starts
  lines.forEach((line, i) => {
    if (FENCE.test(line)) {
      inFence = !inFence
      tailStart = i + 1
    } else if (!inFence && line.trim() === '') {
      tailStart = i + 1
    }
  })
  if (inFence) return text

  let inCode = false
  let strongMarks = 0
  for (const [mark] of lines.slice(tailStart).join('\n').matchAll(/`|\*\*/g)) {
    if (mark === '`') inCode = !inCode
    else if (!inCode) strongMarks += 1
  }
  return `${text}${inCode ? '`' : ''}${strongMarks % 2 ? '**' : ''}`
}

/** All the text inside a Markdown (hast) node, e.g. a whole code block. */
export function textOf(node) {
  if (!node) return ''
  if (node.type === 'text') return node.value
  return (node.children ?? []).map(textOf).join('')
}

/** "language-js" -> "js" (shown on code blocks), or ''. */
export function languageOf(className) {
  const match = /(?:^|\s)language-([\w+#.-]{1,24})(?:\s|$)/.exec(className ?? '')
  return match ? match[1] : ''
}
