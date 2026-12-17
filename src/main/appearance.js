// The Workshop's look: light (the default) or the cozy dark theme, remembered
// in appearance.json in the Workshop's data folder. Main knows it before the
// window exists, so the window's own colour, Windows' title bar and the page
// (tagged by the preload) all start right: a dark Workshop never flashes light.
import { THEMES } from '../shared/themes.js'
import { readJsonFile, writeJsonFile } from './json-file.js'

/** The colour behind the page while it loads: the wall's middle colour. */
export const WINDOW_COLOURS = Object.freeze({ light: '#dcebfa', dark: '#1c2339' })

/** Windows' title bar: dark with the dark theme; otherwise as Windows is set (as before). */
export const TITLE_BARS = Object.freeze({ light: 'system', dark: 'dark' })

const isTheme = (value) => THEMES.includes(value)

export class Appearance {
  #file
  #theme

  constructor({ file, log = console }) {
    this.#file = file
    this.#theme = readJsonFile(file, { isValid: (data) => isTheme(data?.theme), log })?.theme ?? 'light'
  }

  get theme() {
    return this.#theme
  }

  /** Remember `theme` for the next launch. */
  setTheme(theme) {
    if (!isTheme(theme)) throw new Error('Unknown theme')
    if (theme === this.#theme) return
    writeJsonFile(this.#file, { theme })
    this.#theme = theme
  }
}
