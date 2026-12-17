/**
 * Files and folders dropped into the chat: the ones waiting to be sent (with
 * `onRemove`), or the ones a message was sent with. Names only: the puppy opens
 * them himself, like paths dropped into the terminal.
 */
export default function DroppedItems({ items, onRemove = null, testId = 'dropped-items' }) {
  if (!items?.length) return null
  return (
    <ul className={`dropped-items${onRemove ? ' dropped-items--waiting' : ''}`} data-testid={testId}>
      {items.map((item, index) => (
        <li key={item.key ?? `${item.name}-${index}`} className="dropped-items__item" title={item.path ?? item.name}>
          <span className="dropped-items__name">{item.name}</span>
          {onRemove && (
            <button type="button" className="dropped-items__remove" aria-label={`Remove ${item.name}`} onClick={() => onRemove(item.key)}>
              x
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
