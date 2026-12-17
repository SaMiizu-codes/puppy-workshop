// The Files tab's folder tree. Each folder asks the main process (ProjectGate)
// for its entries only when it is opened, a page at a time. Links and odd
// names can't be opened, and picking one only shows why.
// Right-click (or the menu key) on an entry calls `onMenu(entry, x, y)`.
// Which folders are open is `folders` (useOpenFolders.js); the open file's
// row is highlighted, and scrolls into view when it appears or is revealed.
import { useCallback, useEffect, useRef, useState } from 'react'
import { sameItem } from '../../editor-view.js'
import { unwrap } from '../../files-view.js'
import { EntryIcon } from './FileIcons.jsx'

/** One folder's entries, fetched when first shown and again on "Look again" (`refreshKey`). */
function useFolder(projectId, folder, refreshKey) {
  const [state, setState] = useState({ status: 'loading', entries: [], total: 0, more: false, truncated: false })
  const latest = useRef(0)

  const fetchPage = useCallback(
    async (offset) => {
      const request = ++latest.current
      let answer
      try {
        answer = unwrap(await window.workshop.listProjectFolder(projectId, folder, offset), 'listing')
      } catch {
        answer = { failed: 'Something went wrong looking in this folder.' }
      }
      if (request !== latest.current) return // a newer look superseded this one
      const problem = answer.failed ?? answer.refused?.reason
      if (problem) {
        const canRetry = answer.failed ? true : answer.refused.canRetry
        return setState({ status: 'failed', problem, canRetry, entries: [], total: 0, more: false, truncated: false })
      }
      const { entries, total, more, truncated } = answer.value
      setState((old) => ({ status: 'ready', entries: offset === 0 ? entries : [...old.entries, ...entries], total, more, truncated }))
    },
    [projectId, folder],
  )

  useEffect(() => {
    setState((old) => ({ ...old, status: old.status === 'ready' ? 'ready' : 'loading' }))
    void fetchPage(0)
  }, [fetchPage, refreshKey])

  return { ...state, retry: () => fetchPage(0), loadMore: () => fetchPage(state.entries.length) }
}

function EntryRow({ entry, depth, tree }) {
  const row = useRef(null)
  const opens = entry.kind === 'folder' && !entry.kept
  const open = opens && tree.folders.isOpen(entry.path)
  const current = Boolean(tree.selectedPath) && sameItem(tree.selectedPath, entry.path)
  const pick = () => (opens ? tree.folders.toggle(entry.path) : tree.onSelect(entry))
  useEffect(() => {
    if (current) row.current?.scrollIntoView({ block: 'nearest' })
  }, [current, tree.folders.revealed])
  const menu = (event) => {
    event.preventDefault()
    tree.onMenu(entry, event.clientX, event.clientY)
  }
  return (
    <li className="tree__item">
      <button
        ref={row}
        type="button"
        className={`tree__row${entry.kept ? ' tree__row--kept' : ''}${current ? ' tree__row--current' : ''}`}
        style={{ '--depth': depth }}
        onClick={pick}
        onContextMenu={menu}
        aria-expanded={opens ? open : undefined}
        aria-current={current || undefined}
        title={entry.kept?.reason}
        data-testid="tree-row"
        data-path={entry.path}
        data-kept={entry.kept ? 'yes' : 'no'}
      >
        <span className={`tree__chevron${opens ? '' : ' tree__chevron--none'}${open ? ' tree__chevron--open' : ''}`} />
        <EntryIcon entry={entry} open={open} />
        <span className="tree__name">{entry.label}</span>
        {entry.kept && <span className="tree__kept">can’t open</span>}
      </button>
      {open && <FolderContents folder={entry.path} depth={depth + 1} tree={tree} />}
    </li>
  )
}

function FolderContents({ folder, depth, tree }) {
  const listing = useFolder(tree.projectId, folder, tree.refreshKey)
  const indent = { '--depth': depth }
  if (listing.status === 'loading') {
    return (
      <p className="tree__note" style={indent}>
        Sniffing around…
      </p>
    )
  }
  if (listing.status === 'failed') {
    return (
      <div className="tree__trouble" style={indent} role="alert" data-testid="tree-trouble">
        <span>{listing.problem}</span>
        {listing.canRetry && (
          <button type="button" className="tree__retry" onClick={listing.retry}>
            Try again
          </button>
        )}
      </div>
    )
  }
  if (listing.entries.length === 0) {
    return (
      <p className="tree__note" style={indent}>
        (empty folder)
      </p>
    )
  }
  return (
    <ul className="tree__list" data-folder={folder}>
      {listing.entries.map((entry) => (
        <EntryRow key={entry.path} entry={entry} depth={depth} tree={tree} />
      ))}
      {listing.more && (
        // Sticks to the bottom of the tree while this folder is on screen, so it can't be missed.
        <li className="tree__item tree__more-bar">
          <button type="button" className="tree__more" style={indent} onClick={listing.loadMore} data-testid="tree-more">
            <span className="tree__more-count">
              {listing.entries.length.toLocaleString()} of {listing.total.toLocaleString()} shown
            </span>
            <span className="tree__more-action">Show more</span>
          </button>
        </li>
      )}
      {listing.truncated && !listing.more && (
        <li className="tree__note" style={indent}>
          This folder is very big: only the first {listing.total.toLocaleString()} things in it are listed.
        </li>
      )}
    </ul>
  )
}

/** The whole tree, starting at the project folder. `onSelect(entry)` for files and things that can't be opened. */
export default function FileTree({ projectId, projectName, refreshKey, folders, selectedPath, onSelect, onMenu }) {
  const tree = { projectId, refreshKey, folders, selectedPath, onSelect, onMenu }
  return (
    <nav className="tree" aria-label={`${projectName} files`} data-testid="file-tree">
      <h2 className="tree__heading">{projectName}</h2>
      <div className="tree__scroll">
        <FolderContents folder="" depth={0} tree={tree} />
      </div>
    </nav>
  )
}
