// Folder colours and icons a project can wear. Shared by main (validation)
// and renderer (pickers), so the two lists can never drift apart.

export const PROJECT_COLORS = Object.freeze([
  { id: 'peach', label: 'Peach' },
  { id: 'mint', label: 'Mint' },
  { id: 'lavender', label: 'Lavender' },
  { id: 'blue', label: 'Powder blue' },
  { id: 'butter', label: 'Butter' },
  { id: 'rose', label: 'Rose' },
])

export const PROJECT_ICONS = Object.freeze([
  { id: 'star', label: 'Star' },
  { id: 'heart', label: 'Heart' },
  { id: 'paw', label: 'Paw' },
  { id: 'moon', label: 'Moon' },
  { id: 'chef', label: 'Chef hat' },
  { id: 'bloom', label: 'Flower' },
])

export const MAX_PROJECT_NAME_CHARS = 40
