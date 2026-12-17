import { useEffect, useMemo, useRef, useState } from 'react'

/** Fill the message box (Composer listens), e.g. with a Code Puppy command to finish typing. */
export const fillComposer = (text) => window.dispatchEvent(new CustomEvent('workshop-composer-fill', { detail: text }))

/**
 * Ctrl+K: everything in one searchable list. The Workshop's own actions
 * (`actions`: [{ id, label, hint, run }]) and Code Puppy's commands (its own
 * completions for "/", via `complete`), which go into the message box to be
 * finished and sent there. Up/Down choose, Enter picks, Escape closes.
 */
export default function CommandPalette({ actions, complete, onClose }) {
  const [query, setQuery] = useState('')
  const [commands, setCommands] = useState([])
  const [selected, setSelected] = useState(0)
  const input = useRef(null)

  useEffect(() => {
    input.current?.focus()
    let current = true
    complete?.('/').then((found) => current && setCommands(found ?? []))
    return () => {
      current = false
    }
  }, [complete])

  const items = useMemo(() => {
    const wanted = query.trim().toLowerCase()
    const own = actions.map((action) => ({ ...action, group: 'Workshop' }))
    const puppy = commands.map((command) => ({
      id: `cmd:${command.display}`,
      label: command.display,
      hint: command.meta,
      group: 'Code Puppy',
      run: () => fillComposer(`${command.display.split(' ')[0]} `),
    }))
    return [...own, ...puppy].filter((item) => !wanted || `${item.label} ${item.hint ?? ''}`.toLowerCase().includes(wanted))
  }, [actions, commands, query])

  useEffect(() => setSelected(0), [query])

  const pick = (item) => {
    onClose()
    item.run()
  }
  const onKeyDown = (event) => {
    if (event.key === 'Escape') return onClose()
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setSelected((now) => (now + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % Math.max(items.length, 1))
    }
    if (event.key === 'Enter' && items[selected]) {
      event.preventDefault()
      pick(items[selected])
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal palette" role="dialog" aria-modal="true" aria-label="Everything you can do" data-testid="palette">
        <input
          ref={input}
          className="palette__search"
          placeholder="Search actions and Code Puppy commands…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          aria-label="Search"
          data-testid="palette-search"
        />
        <ul className="palette__list" role="listbox">
          {items.map((item, index) => (
            <li key={item.id} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={index === selected}
                className="palette__item"
                onMouseEnter={() => setSelected(index)}
                onClick={() => pick(item)}
                data-testid="palette-item"
              >
                <span className="palette__group">{item.group}</span>
                <span className="palette__label">{item.label}</span>
                {item.hint && <span className="palette__hint">{item.hint}</span>}
              </button>
            </li>
          ))}
          {items.length === 0 && <li className="palette__hint">Nothing matches.</li>}
        </ul>
      </div>
    </div>
  )
}
