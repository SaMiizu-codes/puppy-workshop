// The small right-click menu on a Files tab entry. `items`: [{ label, onPick,
// disabled, hint }]. Closes on a pick, Escape, a click elsewhere, or when the
// window loses focus.
import { useEffect, useRef } from 'react'

const MENU_WIDTH = 230 // keeps the menu inside the window near its right and bottom edges
const MENU_HEIGHT = 200

export default function EntryMenu({ x, y, items, onClose }) {
  const menu = useRef(null)

  useEffect(() => {
    menu.current?.querySelector('button:not(:disabled)')?.focus()
    const clickedAway = (event) => {
      if (!menu.current?.contains(event.target)) onClose()
    }
    const pressed = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('pointerdown', clickedAway)
    window.addEventListener('keydown', pressed)
    window.addEventListener('blur', onClose)
    return () => {
      window.removeEventListener('pointerdown', clickedAway)
      window.removeEventListener('keydown', pressed)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  const place = { left: Math.min(x, window.innerWidth - MENU_WIDTH), top: Math.min(y, window.innerHeight - MENU_HEIGHT) }
  return (
    <ul ref={menu} className="entry-menu" role="menu" style={place} data-testid="entry-menu">
      {items.map((item) => (
        <li key={item.label} role="none">
          <button
            type="button"
            role="menuitem"
            className="entry-menu__item"
            disabled={item.disabled}
            title={item.hint}
            onClick={() => {
              onClose()
              item.onPick()
            }}
          >
            {item.label}
          </button>
        </li>
      ))}
    </ul>
  )
}
