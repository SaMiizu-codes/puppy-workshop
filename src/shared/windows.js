// Which window a preload is loaded into. The Workshop's one preload bundle (a sandboxed preload can't load a second file)
// exposes the Workshop's bridge to the main window and ONLY the secure entry bridge to the secure entry window.
export const WINDOW_SWITCH = '--workshop-window='
export const SECRET_WINDOW = 'secret'
