// One CodeMirror view, showing the active tab's state (each tab keeps its own
// text, undo history and place in the file; see useEditorTabs.js). Every
// change is reported back through `onEdit(id, state, changedText)`.
import { EditorSelection } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { useEffect, useRef } from 'react'

export default function CodeEditor({ tab, docs, jumpSeq, onEdit, takeJump }) {
  const host = useRef(null)
  const view = useRef(null)
  const shown = useRef(null) // the tab id whose state is in the view
  const report = useRef(onEdit)
  report.current = onEdit

  useEffect(() => {
    const editor = new EditorView({
      parent: host.current,
      dispatchTransactions(transactions, target) {
        target.update(transactions)
        report.current(shown.current, target.state, transactions.some((transaction) => transaction.docChanged))
      },
    })
    view.current = editor
    return () => {
      const doc = docs.get(shown.current)
      if (doc) doc.scrollTop = editor.scrollDOM.scrollTop
      editor.destroy()
      view.current = null
      shown.current = null
    }
  }, [docs])

  // Show the tab: after switching to it, or when it was opened or reloaded.
  useEffect(() => {
    const editor = view.current
    const doc = docs.get(tab.id)
    if (!editor || !doc) return
    const before = docs.get(shown.current)
    if (before && shown.current !== tab.id) before.scrollTop = editor.scrollDOM.scrollTop
    shown.current = tab.id
    editor.setState(doc.state)
    editor.requestMeasure({
      read: () => null,
      write: () => {
        editor.scrollDOM.scrollTop = doc.scrollTop ?? 0
      },
    })
    editor.focus()
  }, [docs, tab.id, tab.generation])

  // "Open at line": put the cursor at the start of that line, in the middle of the view.
  useEffect(() => {
    const editor = view.current
    if (!editor || shown.current !== tab.id) return
    const line = takeJump(tab.id)
    if (!line) return
    const { from } = editor.state.doc.line(Math.min(line, editor.state.doc.lines))
    editor.dispatch({ selection: EditorSelection.cursor(from), effects: EditorView.scrollIntoView(from, { y: 'center' }) })
    editor.focus()
  }, [tab.id, tab.generation, jumpSeq, takeJump])

  return <div ref={host} className="code-editor" data-testid="code-editor" data-path={tab.path} />
}
