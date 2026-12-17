// The look main remembered, on <html> before the page first paints (shared by every window's preload).
import { THEME_SWITCH } from '../shared/themes.js'

/**
 * The look main remembered, on <html> before the page first paints (light
 * needs no tag). This runs before the page is parsed, when there is no <html>
 * yet: it is tagged as soon as the parser adds it (an observer runs before
 * anything is painted).
 */
export function tagTheme() {
  const theme = process.argv.find((arg) => arg.startsWith(THEME_SWITCH))?.slice(THEME_SWITCH.length)
  if (theme !== 'dark') return
  const tag = () => document.documentElement?.setAttribute('data-theme', 'dark')
  if (document.documentElement) return tag()
  const watcher = new MutationObserver(() => {
    if (!document.documentElement) return
    tag()
    watcher.disconnect()
  })
  watcher.observe(document, { childList: true })
}
