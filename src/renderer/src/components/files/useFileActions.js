// Managing a project's files from the Files tab: new files and folders,
// rename or move, and the Recycle Bin (main asks Windows "are you sure?"
// first). Open tabs follow renames and moves.
import { useCallback, useState } from 'react'
import { answerOf as ask } from '../../editor-view.js'

/**
 * `naming`: the name dialog's details, or null. `menuItems(entry)`: the
 * right-click menu for a tree entry. `newItem(kind, folder)`: ask for a new
 * file or folder's name. `afterChange()` refreshes the tree; `reveal(path)`
 * opens the folders leading to something new, so it can be seen.
 */
export function useFileActions({ project, onProjectChange, editor, afterChange, reveal, setProblem }) {
  const [naming, setNaming] = useState(null)
  const projectId = project.id

  const guarded = useCallback(
    async (action) => {
      setProblem(null)
      try {
        await action()
      } catch (error) {
        setProblem(error.message)
      }
    },
    [setProblem],
  )

  const newItem = useCallback(
    (kind, folder = '') =>
      setNaming({
        title: kind === 'file' ? 'New file' : 'New folder',
        hint: 'Its path in the project, like src/notes.md',
        value: folder ? `${folder}/` : '',
        action: 'Create',
        submit: async (path) => {
          await ask(() => window.workshop.editorCreate(projectId, path, kind))
          afterChange()
          reveal(path)
          if (kind === 'file') editor.open(path)
        },
      }),
    [projectId, afterChange, reveal, editor],
  )

  const renameOrMove = (entry) =>
    setNaming({
      title: `Rename or move \u201c${entry.label}\u201d`,
      hint: 'Change the name, or the folders before it to move it',
      value: entry.path,
      action: 'Rename',
      submit: async (to) => {
        if (to === entry.path) return
        const { project: updated } = await ask(() => window.workshop.editorMove(projectId, entry.path, to))
        editor.followMove(entry.path, to)
        onProjectChange(updated)
        afterChange()
      },
    })

  const moveToBin = (entry) =>
    guarded(async () => {
      const answer = await ask(() => window.workshop.editorDelete(projectId, entry.path))
      if (answer.removed) editor.forgetRemoved(entry.path)
      onProjectChange(answer.project)
      afterChange()
    })

  const menuItems = (entry) => {
    // A link or odd name: the Workshop never goes through it.
    if (entry.kept) return [{ label: entry.kept.reason ?? 'This can\u2019t be opened here', disabled: true }]
    const folder = entry.kind === 'folder'
    return [
      ...(folder
        ? [
            { label: 'New file here\u2026', onPick: () => newItem('file', entry.path) },
            { label: 'New folder here\u2026', onPick: () => newItem('folder', entry.path) },
          ]
        : [{ label: 'Open', onPick: () => editor.open(entry.path) }]),
      { label: 'Rename or move\u2026', onPick: () => renameOrMove(entry) },
      { label: 'Move to Recycle Bin\u2026', onPick: () => moveToBin(entry) },
    ]
  }

  return { naming, closeNaming: useCallback(() => setNaming(null), []), newItem, menuItems }
}
