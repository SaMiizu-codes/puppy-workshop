// Code Puppy treats any message that starts with "/" (after stripping
// leading spaces) as one of its OWN commands instead of sending it to the
// model. The Workshop sends them as typed (they are Code Puppy's, exactly as
// in PowerShell) and uses this only to offer Code Puppy's completions and to
// tell a command's reply from a model's.
//
// Python strips a few invisible characters that JavaScript's trim() keeps
// (\x1c-\x1f, \x85), so this skips every space, control and invisible
// formatting character first.
const LEADING_SLASH = /^[\s\p{Cc}\p{Cf}]*\//u

/** Would Code Puppy run this message as a slash command? */
export const isSlashCommand = (text) => typeof text === 'string' && LEADING_SLASH.test(text)
