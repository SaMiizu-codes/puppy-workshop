// The Files tab: the project's files and the Workshop's own editor, in every
// project. What is opened or typed here stays in the Workshop; nothing here
// is sent to the puppy. Right-click an entry to open, create, rename, move or
// delete it.
import { useCallback, useEffect, useState } from 'react'
import EditorPane from '../editor/EditorPane.jsx'
import EntryMenu from './EntryMenu.jsx'
import FileTree from './FileTree.jsx'
import NameDialog from './NameDialog.jsx'
import { useFileActions } from './useFileActions.js'

function EditorStrip({ onNewFile, onNewFolder, onLookAgain }) {
  return (
    <div className="banner banner--info files__strip" data-testid="editor-note-strip">
      <span className="files__strip-text">
        <strong>Your editor.</strong> What you open or type here stays in the Workshop: nothing is sent to Code Puppy.
      </span>
      <button type="button" className="button button--ghost button--small" onClick={onNewFile} data-testid="new-file">
        New file
      </button>
      <button type="button" className="button button--ghost button--small" onClick={onNewFolder} data-testid="new-folder">
        New folder
      </button>
      <button type="button" className="button button--ghost button--small" onClick={onLookAgain}>
        Look again
      </button>
    </div>
  )
}

/** `refreshSignal` changes when a reply finishes (it may have changed files): the tree looks again. */
export default function FilesRoom({ project, onProjectChange, editor, folders, refreshSignal = 0 }) {
  const [problem, setProblem] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)
  useEffect(() => {
    if (refreshSignal) setRefreshKey((key) => key + 1)
  }, [refreshSignal])
  const [menu, setMenu] = useState(null) // { entry, x, y }
  const lookAgain = useCallback(() => setRefreshKey((key) => key + 1), [])
  const closeMenu = useCallback(() => setMenu(null), [])
  const actions = useFileActions({ project, onProjectChange, editor, afterChange: lookAgain, reveal: folders.reveal, setProblem })

  // A link or odd name can't be opened: picking it only says why.
  const pick = (entry) => {
    setProblem(entry.kept?.reason ?? null)
    if (!entry.kept) editor.open(entry.path)
  }

  return (
    <div className="files" data-testid="files-room">
      <EditorStrip onNewFile={() => actions.newItem('file')} onNewFolder={() => actions.newItem('folder')} onLookAgain={lookAgain} />
      {problem && (
        <p className="banner banner--error" role="alert" data-testid="files-problem">
          {problem}
        </p>
      )}
      <div className="files__panes">
        <FileTree
          projectId={project.id}
          projectName={project.name}
          refreshKey={refreshKey}
          folders={folders}
          selectedPath={editor.active?.path}
          onSelect={pick}
          onMenu={(entry, x, y) => setMenu({ entry, x, y })}
        />
        <div className="files__editor">
          <EditorPane editor={editor} />
        </div>
      </div>
      {menu && <EntryMenu x={menu.x} y={menu.y} items={actions.menuItems(menu.entry)} onClose={closeMenu} />}
      {actions.naming && <NameDialog {...actions.naming} onClose={actions.closeNaming} />}
    </div>
  )
}
