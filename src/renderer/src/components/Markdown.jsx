import { memo, useContext, useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { fileReferenceOf } from '../editor-view.js'
import { healStreaming, languageOf, MARKDOWN_OPTIONS, textOf } from '../markdown.js'
import { OpenFileContext } from '../open-file.js'

const COPIED_FOR_MS = 1600

/** A code block with its language (if the puppy named one) and a Copy button. */
function CodeBlock({ node, children }) {
  const [label, setLabel] = useState('Copy code')
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  const code = node?.children?.[0]
  const language = languageOf(code?.properties?.className?.join(' '))

  const copy = async () => {
    const ok = await window.workshop.copyText(textOf(code).replace(/\n$/, '')).catch(() => false)
    setLabel(ok ? 'Copied!' : 'Couldn’t copy')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setLabel('Copy code'), COPIED_FOR_MS)
  }

  return (
    <div className="md-code" data-testid="code-block">
      <div className="md-code__bar">
        <span className="md-code__language">{language || 'code'}</span>
        <button type="button" className="md-code__copy" onClick={copy}>
          {label}
        </button>
      </div>
      <pre className="md-code__body">{children}</pre>
    </div>
  )
}

/** Safe web links open in the default browser (the main process sees to that); others are just text. */
function Link({ href, children }) {
  if (!href) {
    return (
      <span className="md-link md-link--plain" title="Links like this can’t be opened from the Workshop">
        {children}
      </span>
    )
  }
  return (
    <a className="md-link" href={href} target="_blank" rel="noreferrer noopener" title={href}>
      {children}
    </a>
  )
}

/** Images are never fetched; the puppy's description of them is shown instead. */
function Picture({ alt }) {
  return <span className="md-picture">[picture{alt ? `: ${alt}` : ''}]</span>
}

/**
 * Inline code. A file the puppy names (`src/App.jsx:42`) becomes a button that
 * opens it in the user's editor, at that line. Code blocks (always ending in a
 * line break) stay plain.
 */
function Code({ className, children }) {
  const files = useContext(OpenFileContext)
  const text = typeof children === 'string' && !className && !children.includes('\n') ? children : null
  const file = files && text ? fileReferenceOf(text, files.folder) : null
  if (!file) return <code className={className}>{children}</code>
  const where = file.line ? ` at line ${file.line}` : ''
  return (
    <button type="button" className="md-file" onClick={() => files.open(file.path, file.line)} title={`Open ${file.path}${where} in the editor`} data-testid="file-link">
      <code>{children}</code>
    </button>
  )
}

const COMPONENTS = Object.freeze({ pre: CodeBlock, code: Code, a: Link, img: Picture })

/**
 * One of the puppy's replies, as formatted Markdown. Memoised, so new thoughts
 * arriving in the cloud above don't make the reply re-render.
 */
function Markdown({ text, streaming }) {
  return (
    <div className="markdown">
      <ReactMarkdown {...MARKDOWN_OPTIONS} components={COMPONENTS}>
        {streaming ? healStreaming(text) : text}
      </ReactMarkdown>
    </div>
  )
}

export default memo(Markdown)
