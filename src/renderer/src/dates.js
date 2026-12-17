// Friendly dates for the saved-chat list.
const DAY_MS = 24 * 60 * 60 * 1000

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
const daysBetween = (earlier, later) => Math.round((startOfDay(later) - startOfDay(earlier)) / DAY_MS)

/** "Today, 4:12 PM" / "Yesterday" / "Monday" / "Nov 18" / "Nov 18, 2025". */
export function friendlyDate(iso, now = new Date(), locale = undefined) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const days = daysBetween(date, now)
  if (days <= 0) return `Today, ${date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}`
  if (days === 1) return 'Yesterday'
  if (days < 7) return date.toLocaleDateString(locale, { weekday: 'long' })
  const sameYear = date.getFullYear() === now.getFullYear()
  return date.toLocaleDateString(locale, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })
}
