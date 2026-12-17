// Words for the project settings (the gear). Pure, so they're easy to test.

const MODES = Object.freeze({
  'read-only': 'Read only: Code Puppy asks you before every file change and every command.',
  auto: 'Auto: Code Puppy goes ahead with changes and commands it considers safe, and asks about the rest.',
  full: 'Full: Code Puppy goes ahead without asking.',
})

/**
 * Code Puppy's own permission mode, said plainly: { text, known }. It is Code
 * Puppy's global setting (the same in PowerShell); the Workshop only shows it.
 */
export function permissionText(mode) {
  if (MODES[mode]) return { text: MODES[mode], known: true }
  if (mode) return { text: `Code Puppy's permission mode is "${mode}".`, known: true }
  return { text: 'Code Puppy hasn\u2019t said which permission mode it is in yet. Send a message, or type /permissions, to find out.', known: false }
}
