// The editor side of the Files tab: a tab per open file (a dot marks unsaved
// changes), the file's name and format, Save, and a bar when the file changed
// on disk meanwhile. What is opened or typed stays in the Workshop.
import { useCallback, useState } from 'react'
import { nameOf } from '../../editor-view.js'
import AskDialog from '../AskDialog.jsx'
import PuppyFace from '../PuppyFace.jsx'
import CodeEditor from './CodeEditor.jsx'

function Card({ mood, title, children, testId }) {
  return (
    <div className="preview__card" data-testid={testId}>
      <PuppyFace mood={mood} size={68} />
      <p className="preview__card-title">{title}</p>
      {children}
    </div>
  )
}

function TabBar({ editor, onClose }) {
  return (
    <div className="editor-tabs" role="tablist" aria-label="Open files">
      {editor.tabs.map((tab) => {
        const current = tab.id === editor.activeId
        return (
          <div key={tab.id} className={`editor-tab${current ? ' editor-tab--current' : ''}`} title={tab.path}>
            <button
              type="button"
              role="tab"
              aria-selected={current}
              className="editor-tab__name"
              onClick={() => editor.setActiveId(tab.id)}
              data-testid="editor-tab"
              data-path={tab.path}
              data-dirty={tab.dirty ? 'yes' : 'no'}
            >
              {nameOf(tab.path)}
              {tab.dirty && <span className="editor-tab__dot" aria-label="unsaved changes" />}
            </button>
            <button type="button" className="editor-tab__close" aria-label={`Close ${nameOf(tab.path)}`} onClick={() => onClose(tab)}>
              {'\u00d7'}
            </button>
          </div>
        )
      })}
    </div>
  )
}

/** "Changed elsewhere" or "gone": she decides whose text wins. */
function ConflictBar({ tab, editor, onClose }) {
  const changed = tab.conflict === 'changed'
  return (
    <div className="editor-bar" role="alert" data-testid="editor-conflict" data-conflict={tab.conflict}>
      <span className="editor-bar__text">
        {changed
          ? 'This file was changed outside the editor (by Code Puppy, perhaps). Reload shows the new version and drops your changes; Keep mine keeps your text, and saving replaces the new version.'
          : 'This file was deleted or moved outside the editor. Keep mine keeps your text, and saving puts the file back.'}
      </span>
      {changed ? (
        <button type="button" className="button button--ghost button--small" onClick={() => editor.reload(tab.id)}>
          Reload
        </button>
      ) : (
        <button type="button" className="button button--ghost button--small" onClick={() => onClose(tab)}>
          Close
        </button>
      )}
      <button type="button" className="button button--ghost button--small" onClick={() => editor.keepMine(tab.id)}>
        Keep mine
      </button>
    </div>
  )
}

function OpenFile({ tab, editor, onClose }) {
  const { eol, bom, mixed } = tab.format
  return (
    <section className="editor" aria-label={`Editing ${nameOf(tab.path)}`} data-testid="editor" data-path={tab.path}>
      <header className="editor__header">
        <div className="editor__titles">
          <h2 className="editor__name">{nameOf(tab.path)}</h2>
          <p className="editor__meta">
            {tab.path} · {eol === '\r\n' ? 'CRLF' : 'LF'} · {bom ? 'UTF-8 with BOM' : 'UTF-8'}
          </p>
        </div>
        <div className="editor__actions">
          <button
            type="button"
            className="button button--send button--small"
            disabled={!tab.dirty || tab.saving}
            onClick={() => editor.save(tab.id)}
            title="Save (Ctrl+S)"
            data-testid="editor-save"
          >
            {tab.saving ? 'Saving\u2026' : tab.dirty ? 'Save' : 'Saved'}
          </button>
        </div>
      </header>
      {tab.conflict && <ConflictBar tab={tab} editor={editor} onClose={onClose} />}
      {tab.note && (
        <p className="editor__note" role="alert" data-testid="editor-note">
          {tab.note}
        </p>
      )}
      {mixed && (
        <p className="preview__warning" role="note">
          This file mixes CRLF and LF line endings; saving uses {eol === '\r\n' ? 'CRLF' : 'LF'} for every line.
        </p>
      )}
      <CodeEditor tab={tab} docs={editor.docs} jumpSeq={editor.jumpSeq} onEdit={editor.noteEdit} takeJump={editor.takeJump} />
    </section>
  )
}

export default function EditorPane({ editor }) {
  const [closing, setClosing] = useState(null) // a tab with unsaved changes she asked to close
  const askClose = useCallback((tab) => (tab.dirty ? setClosing(tab) : editor.close(tab.id)), [editor])
  const stay = useCallback(() => setClosing(null), [])
  const tab = editor.active

  let body
  if (!tab) {
    body = (
      <Card mood="happy" title="Pick a file to open it." testId="editor-empty">
        <p className="preview__card-hint">What you open or type here stays in the Workshop. Ctrl+S saves, Ctrl+F finds, Ctrl+Z undoes.</p>
      </Card>
    )
  } else if (tab.status === 'loading') {
    body = <Card mood="thinking" title={'Fetching it\u2026'} testId="editor-loading" />
  } else if (tab.status === 'failed') {
    body = (
      <Card mood="worried" title={`Can\u2019t open ${nameOf(tab.path)}`} testId="editor-trouble">
        <p className="preview__card-text">{tab.problem}</p>
        <button type="button" className="button button--ghost button--small" onClick={() => editor.reload(tab.id)}>
          Try again
        </button>
      </Card>
    )
  } else {
    body = <OpenFile tab={tab} editor={editor} onClose={askClose} />
  }

  return (
    <>
      {editor.tabs.length > 0 && <TabBar editor={editor} onClose={askClose} />}
      {body}
      {closing && (
        <AskDialog
          title={`Close \u201c${nameOf(closing.path)}\u201d without saving?`}
          detail="Your changes to it will be lost."
          go="Close without saving"
          stay="Keep editing"
          onGo={() => {
            setClosing(null)
            editor.close(closing.id)
          }}
          onStay={stay}
          testId="close-unsaved"
        />
      )}
    </>
  )
}
