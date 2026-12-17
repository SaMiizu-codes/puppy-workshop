// Getting a picture file (picked, pasted or dropped) ready to send. Big ones
// are shrunk here; main checks every picture again from its bytes anyway.
import { fitWithin, MAX_PICTURE_BYTES, MAX_PICTURE_SIDE, pictureProblem } from '../../shared/pictures.js'

// WebP keeps see-through parts (JPEG wouldn't) and stays small.
const SHRUNK_TYPE = 'image/webp'
const SHRUNK_QUALITY = 0.9

const asDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

/** The file itself if it's small enough, otherwise a shrunk copy. */
async function smallEnough(file) {
  const bitmap = await createImageBitmap(file)
  try {
    if (Math.max(bitmap.width, bitmap.height) <= MAX_PICTURE_SIDE && file.size <= MAX_PICTURE_BYTES) return file
    const { width, height } = fitWithin(bitmap.width, bitmap.height)
    const canvas = new OffscreenCanvas(width, height)
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height)
    return await canvas.convertToBlob({ type: SHRUNK_TYPE, quality: SHRUNK_QUALITY })
  } finally {
    bitmap.close()
  }
}

/** A picture ready to send: { name, bytes, url } (url: a data: URL to show it). Throws an Error in plain words. */
export async function preparePicture(file) {
  const name = file.name || 'Pasted picture'
  const problem = pictureProblem(file)
  if (problem) throw new Error(`${name}: ${problem}`)
  let ready
  try {
    ready = await smallEnough(file)
  } catch {
    throw new Error(`${name} couldn\u2019t be opened as a picture.`)
  }
  if (ready.size > MAX_PICTURE_BYTES) throw new Error(`${name} is too big to send, even made smaller.`)
  return { name, bytes: new Uint8Array(await ready.arrayBuffer()), url: await asDataUrl(ready) }
}
