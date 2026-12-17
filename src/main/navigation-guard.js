import { externalUrl } from '../shared/links.js'

/**
 * Keeps a page where it is: no popups, no navigating away, no webviews.
 * If the page asks to go to a safe web address (a link in one of the puppy's
 * replies), that address opens in the default browser instead, never
 * inside the Workshop window. Anything else is simply refused.
 */
export function guardNavigation(contents, openExternal) {
  const sendToBrowser = (url) => {
    const safe = externalUrl(url)
    if (safe) Promise.resolve(openExternal(safe)).catch(() => {}) // no browser? nothing else to do
  }
  contents.setWindowOpenHandler(({ url }) => {
    sendToBrowser(url)
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event, url) => {
    event.preventDefault()
    sendToBrowser(event.url ?? url)
  })
  contents.on('will-attach-webview', (event) => event.preventDefault())
}
