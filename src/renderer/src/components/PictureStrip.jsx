import { useEffect, useState } from 'react'

/** One picture, big, over everything. Click anywhere (or Escape) to close. */
function PictureViewer({ picture, onClose }) {
  useEffect(() => {
    const onKeyDown = (event) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])
  return (
    <div className="modal-backdrop picture-viewer" role="dialog" aria-modal="true" aria-label={picture.name} onClick={onClose} data-testid="picture-viewer">
      <img className="picture-viewer__image" src={picture.url} alt={picture.name} />
    </div>
  )
}

/**
 * A row of pictures: the ones waiting to be sent (with `onRemove`), or the
 * ones a message was sent with. Click one to see it big. A saved picture
 * whose kept copy is gone (url null) says so instead.
 */
export default function PictureStrip({ pictures, onRemove = null, testId = 'pictures' }) {
  const [viewing, setViewing] = useState(null)
  if (!pictures?.length) return null
  return (
    <>
      <ul className={`picture-strip${onRemove ? ' picture-strip--waiting' : ''}`} data-testid={testId}>
        {pictures.map((picture, index) => {
          const name = picture.name ?? `Picture ${index + 1}`
          return (
            <li key={picture.key ?? `${picture.id}-${index}`} className="picture-strip__item">
              {picture.url ? (
                <button type="button" className="picture-strip__open" onClick={() => setViewing({ name, url: picture.url })} title={`Show ${name} bigger`}>
                  <img className="picture-strip__image" src={picture.url} alt={name} />
                </button>
              ) : (
                <span className="picture-strip__missing" data-testid="picture-missing">
                  Picture no longer kept
                </span>
              )}
              {onRemove && (
                <button type="button" className="picture-strip__remove" aria-label={`Remove ${name}`} onClick={() => onRemove(picture.key)}>
                  ×
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {viewing && <PictureViewer picture={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}
