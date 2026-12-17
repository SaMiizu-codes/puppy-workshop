// The sun/moon switch: the light Workshop (the default) or the cozy dark one.
// <html data-theme="dark"> re-tints every colour at once (theme-dark.css), so
// nothing re-renders: open chats and unsaved edits are untouched. Main
// remembers the choice, and sets it before the next launch paints.
import { useState } from 'react'

const root = document.documentElement
const themeNow = () => (root.dataset.theme === 'dark' ? 'dark' : 'light')

function Sun() {
  return (
    <svg className="theme-toggle__icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
    </svg>
  )
}

function Moon() {
  return (
    <svg className="theme-toggle__icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" />
    </svg>
  )
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState(themeNow)
  const dark = theme === 'dark'

  const flip = () => {
    const next = dark ? 'light' : 'dark'
    if (next === 'dark') root.dataset.theme = 'dark'
    else delete root.dataset.theme
    setTheme(next)
    // If it can't be remembered, it still applies now; the next launch just starts as before.
    window.workshop.setTheme(next).catch(() => {})
  }

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-pressed={dark}
      aria-label="Dark mode"
      title={dark ? 'Switch to the light Workshop' : 'Switch to the dark Workshop'}
      onClick={flip}
      data-testid="theme-toggle"
    >
      <span className={`theme-toggle__side${dark ? '' : ' theme-toggle__side--on'}`}>
        <Sun />
      </span>
      <span className={`theme-toggle__side${dark ? ' theme-toggle__side--on' : ''}`}>
        <Moon />
      </span>
    </button>
  )
}
