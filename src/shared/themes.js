// The Workshop's two looks (main/appearance.js remembers which; the page's
// theme-dark.css is the dark one), and the switch that carries the chosen one
// from main into the preload, so the page is tagged before it first paints.
export const THEMES = Object.freeze(['light', 'dark'])
export const THEME_SWITCH = '--workshop-theme='
