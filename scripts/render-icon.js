// Draws build/icon.svg with Electron (no extra tools), so the artwork has one source.
//   npx electron scripts/render-icon.js            previews in test-results/icon-preview
//   npx electron scripts/render-icon.js --final    build/icon.png (512px), used by the installer
// electron-builder turns build/icon.png into the Windows .ico itself.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow } from 'electron'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SVG = readFileSync(path.join(ROOT, 'build', 'icon.svg'), 'utf8')
const FINAL = process.argv.includes('--final')
const SIZES = [256, 64, 48, 32, 24, 16] // what Windows shows: Explorer, desktop, Start, taskbar
const BACKGROUNDS = ['#f3f3f3', '#202020', '#5d6fd0'] // light, dark and a coloured desktop

// Runs in a hidden, sandboxed page with nothing but this drawing code.
const drawPage = (svg, sizes, backgrounds, final) => `
<script>
window.draw = async () => {
  const img = new Image()
  img.src = 'data:image/svg+xml;base64,' + btoa(${JSON.stringify(svg)})
  await img.decode()
  const png = (canvas) => canvas.toDataURL('image/png')
  if (${final}) {
    const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 })
    c.getContext('2d').drawImage(img, 0, 0, 512, 512)
    return { 'icon.png': png(c) }
  }
  const sizes = ${JSON.stringify(sizes)}, backgrounds = ${JSON.stringify(backgrounds)}
  const pad = 24, width = sizes.reduce((sum, s) => sum + s + pad, pad), row = 256 + pad * 2
  const sheet = Object.assign(document.createElement('canvas'), { width, height: row * backgrounds.length })
  const g = sheet.getContext('2d')
  backgrounds.forEach((bg, i) => {
    g.fillStyle = bg; g.fillRect(0, i * row, width, row)
    let x = pad
    for (const s of sizes) {
      // Each size drawn small first, then shown 1:1, like Windows would.
      const c = Object.assign(document.createElement('canvas'), { width: s, height: s })
      c.getContext('2d').drawImage(img, 0, 0, s, s)
      g.drawImage(c, x, i * row + pad + (256 - s))
      x += s + pad
    }
  })
  // The small sizes blown up 6x, pixel for pixel, to judge them.
  const zoom = Object.assign(document.createElement('canvas'), { width: (48 + 32 + 24 + 16) * 6 + pad * 5, height: 48 * 6 + pad * 2 })
  const z = zoom.getContext('2d'); z.imageSmoothingEnabled = false
  z.fillStyle = backgrounds[0]; z.fillRect(0, 0, zoom.width, zoom.height)
  let zx = pad
  for (const s of [48, 32, 24, 16]) {
    const c = Object.assign(document.createElement('canvas'), { width: s, height: s })
    c.getContext('2d').drawImage(img, 0, 0, s, s)
    z.drawImage(c, zx, pad + (48 - s) * 6, s * 6, s * 6)
    zx += s * 6 + pad
  }
  return { 'preview-sizes.png': png(sheet), 'preview-small-zoomed.png': png(zoom) }
}
</script>`

app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } })
  try {
    await window.loadURL(`data:text/html;base64,${Buffer.from(drawPage(SVG, SIZES, BACKGROUNDS, FINAL)).toString('base64')}`)
    const files = await window.webContents.executeJavaScript('window.draw()')
    const outDir = FINAL ? path.join(ROOT, 'build') : path.join(ROOT, 'test-results', 'icon-preview')
    mkdirSync(outDir, { recursive: true })
    for (const [name, dataUrl] of Object.entries(files)) {
      const target = path.join(outDir, name)
      writeFileSync(target, Buffer.from(dataUrl.split(',')[1], 'base64'))
      console.log(`wrote ${path.relative(ROOT, target)}`)
    }
    app.exit(0)
  } catch (error) {
    console.error(error)
    app.exit(1)
  }
})
