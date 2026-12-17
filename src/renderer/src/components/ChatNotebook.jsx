import { useEffect, useRef, useState } from 'react'
import { isDraft } from '../chat-state.js'
import { friendlyDate } from '../dates.js'
import { useNames } from '../profile.js'
import PuppyFace from './PuppyFace.jsx'

function EmptyNotebook({ searching }) {
  const { puppy } = useNames()
  return (
    <div className="notebook__empty" data-testid="notebook-empty">
      <PuppyFace mood="happy" size={52} />
      <p className="notebook__empty-title">{searching ? 'No chats match' : 'No saved chats yet'}</p>
      {!searching && <p className="notebook__empty-hint">Say hi below and {puppy} will tuck your chat in here for later.</p>}
    </div>
  )
}

/** The little menu on a card: rename, archive (or bring back), delete. Old Workshop chats can't be deleted. */
function CardMenu({ conversation, onRename, onFork, onArchive, onDelete, onClose }) {
  const menu = useRef(null)
  useEffect(() => {
    menu.current?.querySelector('button')?.focus()
    const close = (event) => (event.type === 'keydown' ? event.key === 'Escape' : !menu.current?.contains(event.target)) && onClose()
    window.addEventListener('keydown', close)
    window.addEventListener('mousedown', close)
    return () => {
      window.removeEventListener('keydown', close)
      window.removeEventListener('mousedown', close)
    }
  }, [onClose])
  const item = (label, action, testId) => (
    <button type="button" role="menuitem" className="chat-card__menu-item" onClick={() => (onClose(), action())} data-testid={testId}>
      {label}
    </button>
  )
  return (
    <div className="chat-card__menu" role="menu" ref={menu} data-testid="chat-menu">
      {item('Rename', onRename, 'chat-rename')}
      {(!conversation.legacy || conversation.importedAs) && item('Fork (a copy to try something else)', onFork, 'chat-fork')}
      {item(conversation.archived ? 'Bring back from archive' : 'Archive', onArchive, 'chat-archive')}
      {!conversation.legacy && item('Delete\u2026', onDelete, 'chat-delete')}
    </div>
  )
}

function ChatCard({ conversation, current, answering, onOpen, manage }) {
  const { puppy } = useNames()
  const [menuOpen, setMenuOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(conversation.title)
  const finishRename = () => {
    setRenaming(false)
    if (name.trim() && name.trim() !== conversation.title) manage.rename(conversation.id, name.trim())
  }
  return (
    <li className="chat-card__row" data-legacy={conversation.legacy ? 'yes' : 'no'}>
      {renaming ? (
        <input
          className="chat-card chat-card__rename"
          aria-label="Chat name"
          value={name}
          autoFocus
          onChange={(event) => setName(event.target.value)}
          onBlur={finishRename}
          onKeyDown={(event) => {
            if (event.key === 'Enter') finishRename()
            if (event.key === 'Escape') setRenaming(false)
          }}
          data-testid="chat-rename-input"
        />
      ) : (
        <button
          type="button"
          className={`chat-card${current ? ' chat-card--current' : ''}`}
          aria-current={current ? 'true' : undefined}
          data-testid="chat-card"
          onClick={() => onOpen(conversation.id)}
        >
          <span className="chat-card__title">{conversation.title}</span>
          <span className="chat-card__date">
            {friendlyDate(conversation.updatedAt)}
            {conversation.legacy && (
              <span className="chat-card__legacy" data-testid="legacy-badge">
                {' '}
                · {conversation.importedAs ? 'continued from the old Workshop' : 'from the old Workshop'}
              </span>
            )}
            {conversation.archived && <span className="chat-card__legacy"> · archived</span>}
            {answering && <span className="chat-card__busy"> · {puppy} is writing…</span>}
          </span>
        </button>
      )}
      <button
        type="button"
        className="chat-card__more"
        aria-label={`More for ${conversation.title}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
        data-testid="chat-more"
      >
        ⋯
      </button>
      {menuOpen && (
        <CardMenu
          conversation={conversation}
          onClose={() => setMenuOpen(false)}
          onRename={() => {
            setName(conversation.title)
            setRenaming(true)
          }}
          onFork={() => manage.fork(conversation.id)}
          onArchive={() => manage.archive(conversation.id, !conversation.archived)}
          onDelete={() => manage.remove(conversation.id)}
        />
      )}
    </li>
  )
}

/**
 * The saved-chats notebook beside the chat: a little spiral-bound notebook
 * with a ribbon bookmark and one lined card per chat. Folds down to just its
 * spine. A search box finds chats by name or by what was said in them
 * (Code Puppy's own search); archived chats can be shown and brought back.
 * `manage`: { rename, archive, remove, search(query, archived) → chats | null, problem }.
 */
export default function ChatNotebook({ conversations, openKey, answeringKey, collapsed, onToggle, onOpen, onNewChat, manage }) {
  const [query, setQuery] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [found, setFound] = useState(null) // the search's (or archive view's) chats; null: the normal list
  const searching = query.trim() !== '' || showArchived

  useEffect(() => {
    if (!searching || !manage) {
      setFound(null)
      return
    }
    let current = true
    const timer = setTimeout(async () => {
      const chats = await manage.search(query, showArchived)
      if (current) setFound(chats ? chats.filter((chat) => showArchived || !chat.archived || query.trim()) : [])
    }, 200)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query, showArchived, searching, manage, conversations])

  if (collapsed) {
    return (
      <aside className="notebook notebook--collapsed" aria-label="Saved chats" data-testid="chat-notebook">
        <button type="button" className="notebook__spine" aria-expanded="false" onClick={onToggle}>
          <span className="notebook__spine-label">Saved chats</span>
          <span className="visually-hidden"> (show)</span>
        </button>
      </aside>
    )
  }

  const shown = searching ? found : conversations
  return (
    <aside className="notebook" aria-label="Saved chats" data-testid="chat-notebook">
      <span className="notebook__ribbon" aria-hidden="true" />
      <div className="notebook__pages" id="notebook-pages">
        <div className="notebook__header">
          <h2 className="notebook__heading">Saved chats</h2>
          <button type="button" className="notebook__hide" aria-expanded="true" aria-controls="notebook-pages" title="Hide saved chats" onClick={onToggle}>
            <span aria-hidden="true">‹</span>
            <span className="visually-hidden">Hide saved chats</span>
          </button>
        </div>
        <button type="button" className={`notebook__new${isDraft(openKey) ? ' notebook__new--current' : ''}`} onClick={onNewChat}>
          + New chat
        </button>
        {manage && (
          <div className="notebook__tools">
            <input
              type="search"
              className="notebook__search"
              placeholder="Search chats…"
              aria-label="Search chats"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              data-testid="chat-search"
            />
            <label className="notebook__archived">
              <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} data-testid="show-archived" />
              Archived
            </label>
          </div>
        )}
        {manage?.problem && (
          <p className="notebook__problem" role="alert" data-testid="chat-manage-problem">
            {manage.problem}
          </p>
        )}
        {shown === null ? null : shown.length === 0 ? (
          <EmptyNotebook searching={searching} />
        ) : (
          <ol className="notebook__list">
            {shown.map((conversation) => (
              <ChatCard
                key={conversation.id}
                conversation={conversation}
                current={conversation.id === openKey}
                answering={conversation.id === answeringKey}
                onOpen={onOpen}
                manage={manage}
              />
            ))}
          </ol>
        )}
      </div>
    </aside>
  )
}
