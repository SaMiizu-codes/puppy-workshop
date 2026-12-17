import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ReactMarkdown from 'react-markdown'
import { externalUrl } from '../../src/shared/links.js'
import { guardNavigation } from '../../src/main/navigation-guard.js'
import { healStreaming, languageOf, MARKDOWN_OPTIONS, safeUrl, textOf } from '../../src/renderer/src/markdown.js'

/** Render Markdown exactly as the app configures it (minus the custom components). */
const render = (markdown) => renderToStaticMarkup(createElement(ReactMarkdown, MARKDOWN_OPTIONS, markdown))

// ---------- which links may open ----------

test('only full http and https addresses count as safe links', () => {
  assert.equal(externalUrl('https://example.com/soup?x=1'), 'https://example.com/soup?x=1')
  assert.equal(externalUrl('  http://example.com  '), 'http://example.com/')
  for (const unsafe of [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///C:/Windows/System32',
    'vbscript:msgbox',
    'ms-settings:privacy',
    'mailto:a@b.c',
    '/relative/path',
    'soup.md',
    '#top',
    'https://good.com@evil.com/',
    'https://user:pass@example.com/',
    `https://example.com/${'a'.repeat(3000)}`,
    '',
    null,
    42,
  ]) {
    assert.equal(externalUrl(unsafe), null, `should refuse ${String(unsafe).slice(0, 40)}`)
  }
})

test('the page keeps safe link targets and drops every other URL, images included', () => {
  assert.equal(safeUrl('https://example.com', 'href'), 'https://example.com/')
  assert.equal(safeUrl('javascript:alert(1)', 'href'), null)
  assert.equal(safeUrl('https://example.com/cat.png', 'src'), null, 'images are never fetched')
})

// ---------- the main process: nothing navigates, safe links go to the browser ----------

function fakeWebContents() {
  const handlers = {}
  return {
    handlers,
    setWindowOpenHandler: (handler) => (handlers.open = handler),
    on: (name, handler) => (handlers[name] = handler),
  }
}
const fakeEvent = (url) => ({ url, prevented: false, preventDefault() { this.prevented = true } })

test('links asking for a new window open in the default browser; the window opens nothing itself', () => {
  const contents = fakeWebContents()
  const opened = []
  guardNavigation(contents, (url) => opened.push(url))
  assert.deepEqual(contents.handlers.open({ url: 'https://example.com/a' }), { action: 'deny' })
  assert.deepEqual(contents.handlers.open({ url: 'javascript:alert(1)' }), { action: 'deny' })
  assert.deepEqual(contents.handlers.open({ url: 'file:///C:/Windows/notepad.exe' }), { action: 'deny' })
  assert.deepEqual(opened, ['https://example.com/a'])
})

test('the Workshop page can never navigate away, and webviews are refused', () => {
  const contents = fakeWebContents()
  const opened = []
  guardNavigation(contents, (url) => opened.push(url))
  const web = fakeEvent('https://example.com/b')
  const sneaky = fakeEvent('file:///C:/secret.html')
  const webview = fakeEvent()
  contents.handlers['will-navigate'](web)
  contents.handlers['will-navigate'](sneaky)
  contents.handlers['will-attach-webview'](webview)
  assert.ok(web.prevented && sneaky.prevented && webview.prevented)
  assert.deepEqual(opened, ['https://example.com/b'])
})

test('a browser that fails to open never crashes the app', async () => {
  const contents = fakeWebContents()
  guardNavigation(contents, () => Promise.reject(new Error('no browser')))
  assert.deepEqual(contents.handlers.open({ url: 'https://example.com' }), { action: 'deny' })
  await new Promise((resolve) => setImmediate(resolve)) // an unhandled rejection would fail the test run
})

// ---------- what the Markdown becomes ----------

test('the formatting Alex asked for comes out as real formatting', () => {
  const html = render(
    [
      '## Soup plan',
      'Some **bold**, some *italic*, and `inline_code()`.',
      '',
      '- carrots',
      '- peas',
      '',
      '1. chop',
      '2. stir',
      '',
      '> Good soup takes time.',
      '',
      '[Recipe](https://example.com/soup)',
      '',
      '```js',
      'const soup = "tomato"',
      '```',
    ].join('\n'),
  )
  for (const expected of [
    '<h2>Soup plan</h2>',
    '<strong>bold</strong>',
    '<em>italic</em>',
    '<code>inline_code()</code>',
    '<ul>',
    '<li>carrots</li>',
    '<ol>',
    '<li>stir</li>',
    '<blockquote>',
    '<a href="https://example.com/soup">Recipe</a>',
    '<pre><code class="language-js">const soup = &quot;tomato&quot;\n</code></pre>',
  ]) {
    assert.ok(html.includes(expected), `missing ${expected} in ${html}`)
  }
})

test('raw HTML and scripts are shown as harmless text, never run', () => {
  const html = render('Hi <script>alert(1)</script> <img src=x onerror="alert(2)"> <b>bold?</b>\n\n<iframe src="https://evil.com"></iframe>')
  assert.ok(!/<script|<img|<b>|<iframe/i.test(html), html)
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), 'the words are still visible')
})

test('unsafe links lose their address; Markdown images load nothing', () => {
  const html = render('[click](javascript:alert(1)) [file](file:///C:/x) ![cat](https://evil.com/track.png) <https://ok.com>')
  assert.ok(!/javascript:|file:|evil\.com|src=/.test(html), html)
  assert.ok(html.includes('<a>click</a>'), 'an unsafe link keeps its words but has no address')
  assert.ok(html.includes('<a href="https://ok.com/">'), 'plain web links still work')
})

// ---------- streaming: half-written formatting ----------

test('half-written bold and code are closed while Biscuit types', () => {
  assert.equal(healStreaming('This is **very'), 'This is **very**')
  assert.equal(healStreaming('Run `npm te'), 'Run `npm te`')
  assert.equal(healStreaming('**bold `co'), '**bold `co`**')
  assert.equal(healStreaming('`a ** b` and **c'), '`a ** b` and **c**', 'stars inside code don\u2019t count')
})

test('finished formatting, earlier paragraphs and code blocks are left alone', () => {
  for (const text of [
    'All **done** here.',
    'Old **unclosed\n\nNew paragraph',
    '```py\nx = 2 ** 3\n`',
    '```\nprint("**")\n```\nDone.',
    '- item one\n- item two',
    '',
  ]) {
    assert.equal(healStreaming(text), text)
  }
  assert.equal(healStreaming(null), null)
})

test('code block helpers find the text and the language', () => {
  const block = { type: 'element', children: [{ type: 'text', value: 'a\n' }, { type: 'element', children: [{ type: 'text', value: 'b' }] }] }
  assert.equal(textOf(block), 'a\nb')
  assert.equal(textOf(undefined), '')
  assert.equal(languageOf('language-js'), 'js')
  assert.equal(languageOf('foo language-c++ bar'), 'c++')
  assert.equal(languageOf(undefined), '')
  assert.equal(languageOf('language-<script>'), '')
})
