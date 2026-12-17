// Pictures sent to the puppy: the rules the window and main share. The window
// gets them ready (shrinking big ones); main checks every one again from its
// actual bytes, keeps a copy, and hands it to Code Puppy's engine with the prompt.

/** The picture types every model Code Puppy offers can read, with the file ending each is kept under. */
export const PICTURE_TYPES = Object.freeze({
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
})

/** Per message. */
export const MAX_PICTURES = 6

/** Per picture: about 5 MB once encoded for the model (the smallest provider limit). */
export const MAX_PICTURE_BYTES = 3_750_000

/** Longer sides are shrunk to this before sending: models scale bigger ones down anyway. */
export const MAX_PICTURE_SIDE = 2048

/**
 * The words of a message that is only pictures. Code Puppy's saved history
 * keeps a message's words but not its pictures, so with no words at all the
 * message would vanish when the chat is reopened. Never shown in the chat.
 */
export const PICTURE_ONLY_TEXT = '(Picture sent without a message.)'

/** A kept picture's id: the SHA-256 of its bytes. */
export const PICTURE_ID = /^[0-9a-f]{64}$/

/** Why a picture file can't be sent as it is ({ type, size } like a File), or '' when it can. */
export function pictureProblem({ type, size }) {
  if (!PICTURE_TYPES[type]) return 'Pictures can be PNG, JPEG, GIF or WebP.'
  if (!(size > 0)) return 'That picture is empty.'
  return ''
}

/** The size to shrink a picture to so its longer side fits `max` (unchanged if it already does). */
export function fitWithin(width, height, max = MAX_PICTURE_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}
