// CodeMirror 6, dressed in the Workshop's colours: line numbers, syntax
// colours for the languages the user's projects use, find and replace (Ctrl+F,
// Ctrl+H), undo and redo, and Ctrl+S to save.
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import { python } from '@codemirror/lang-python'
import { sql } from '@codemirror/lang-sql'
import { bracketMatching, HighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language'
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search'
import { EditorState } from '@codemirror/state'
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { languageOf, nameOf } from '../../editor-view.js'

const LANGUAGES = Object.freeze({
  javascript: () => javascript(),
  jsx: () => javascript({ jsx: true }),
  typescript: () => javascript({ typescript: true }),
  tsx: () => javascript({ jsx: true, typescript: true }),
  json: () => json(),
  markdown: () => markdown(),
  css: () => css(),
  html: () => html(),
  python: () => python(),
  sql: () => sql(),
})

const CODE_FONT = "'Cascadia Code', Consolas, 'Courier New', monospace"

const workshopTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--bright)', color: 'var(--ink)', fontSize: '0.86rem' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: CODE_FONT, lineHeight: '1.5' },
  '.cm-content': { caretColor: 'var(--ink)', padding: '8px 0' },
  '.cm-cursor, .cm-dropCursor': { borderLeft: '2px solid var(--ink)' },
  '.cm-gutters': { backgroundColor: 'var(--cream)', color: 'var(--ink-soft)', borderRight: '2px dashed var(--peri-soft)' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 12px' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--peri-soft) 30%, transparent)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--peri-soft)', color: 'var(--ink)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
    backgroundColor: 'var(--lavender)',
  },
  '.cm-selectionMatch': { backgroundColor: 'color-mix(in srgb, var(--butter) 55%, transparent)' },
  '.cm-matchingBracket': { backgroundColor: 'var(--peri-soft)', outline: '1px solid var(--peri)' },
  '.cm-searchMatch': { backgroundColor: 'var(--butter)', outline: '1px solid var(--butter-deep)' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'var(--honey-light)' },
  '.cm-panels': { backgroundColor: 'var(--paper)', color: 'var(--ink)' },
  '.cm-panels-top': { borderBottom: '2px dashed var(--peri-soft)' },
  '.cm-panel.cm-search': { padding: '8px 36px 8px 10px', fontFamily: 'inherit', fontSize: '0.85rem' },
  '.cm-panel.cm-search label': { fontSize: '0.82rem' },
  '.cm-textfield': {
    padding: '3px 8px',
    border: '2px solid var(--line)',
    borderRadius: '10px',
    backgroundColor: 'var(--bright)',
    color: 'var(--ink)',
    font: 'inherit',
  },
  '.cm-button': {
    padding: '3px 10px',
    border: '2px solid var(--line)',
    borderRadius: '10px',
    backgroundImage: 'none',
    backgroundColor: 'var(--paper)',
    color: 'var(--ink)',
    font: 'inherit',
    fontWeight: '700',
    cursor: 'pointer',
  },
  '.cm-button:hover': { backgroundColor: 'var(--peri-soft)' },
  '.cm-panel.cm-search [name=close]': { fontSize: '1.3rem', color: 'var(--ink)', cursor: 'pointer' },
})

// Gentle colours that still read clearly (each theme sets them: styles.css, theme-dark.css).
const workshopColours = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.moduleKeyword, tags.operatorKeyword], color: 'var(--code-keyword)' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: 'var(--code-string)' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: 'var(--ink-soft)', fontStyle: 'italic' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--code-number)' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--code-function)' },
  { tag: [tags.definition(tags.variableName), tags.definition(tags.propertyName)], color: 'var(--code-definition)' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: 'var(--code-type)' },
  { tag: [tags.tagName], color: 'var(--code-tag)' },
  { tag: [tags.attributeName, tags.propertyName], color: 'var(--code-attribute)' },
  { tag: [tags.heading], color: 'var(--ink)', fontWeight: '800' },
  { tag: [tags.strong], fontWeight: '800' },
  { tag: [tags.emphasis], fontStyle: 'italic' },
  { tag: [tags.link, tags.url], color: 'var(--code-function)', textDecoration: 'underline' },
  { tag: [tags.invalid], color: 'var(--berry-dark)' },
])

/**
 * A fresh editor state for one file: `text`, coloured by its file ending.
 * `onSave()` runs on Ctrl+S.
 */
export function editorState(relative, text, onSave) {
  const language = LANGUAGES[languageOf(relative)]
  return EditorState.create({
    doc: text,
    extensions: [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      history(),
      drawSelection(),
      indentOnInput(),
      bracketMatching(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      search({ top: true }),
      syntaxHighlighting(workshopColours),
      keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => (onSave(), true) }, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
      EditorView.contentAttributes.of({ 'aria-label': `Editing ${nameOf(relative)}` }),
      workshopTheme,
      language ? language() : [],
    ],
  })
}
