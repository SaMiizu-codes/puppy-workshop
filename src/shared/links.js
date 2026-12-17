// The one rule for links in the puppy's replies, shared by the page (what's
// clickable) and the main process (what may open in the default browser).

const WEB_PROTOCOLS = new Set(['http:', 'https:'])
const MAX_URL_CHARS = 2048

/**
 * A full web address (http/https only) that's safe to hand to the default
 * browser, tidied up, or null. Relative links, `javascript:`, `file:`,
 * `data:` and the like are all null, as are addresses with a user name or
 * password tucked in (a classic trick to disguise where a link really goes).
 */
export function externalUrl(href) {
  if (typeof href !== 'string' || href.length > MAX_URL_CHARS) return null
  let url
  try {
    url = new URL(href.trim())
  } catch {
    return null
  }
  if (!WEB_PROTOCOLS.has(url.protocol) || url.username || url.password) return null
  return url.href
}
