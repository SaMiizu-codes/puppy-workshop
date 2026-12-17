// ProjectGate: why a file (or a project folder) was blocked. Every refusal is
// a stable `code` for programs plus a plain-language `reason` for the user.
// Reasons never include file contents or full Windows paths.

export const Blocked = Object.freeze({
  INVALID_PATH: 'invalid-path',
  LOOKALIKE_NAME: 'look-alike-name',
  DEVICE_NAME: 'device-name',
  SENSITIVE: 'sensitive',
  NOT_FOUND: 'not-found',
  NOT_A_FILE: 'not-a-file',
  NOT_A_FOLDER: 'not-a-folder',
  LINK: 'link',
  HARD_LINK: 'hard-link',
  NOT_REAL_NAME: 'not-real-name',
  CHANGED: 'changed',
  PROJECT_CHANGED: 'project-changed',
  IN_USE: 'in-use',
  NO_ACCESS: 'no-access',
  UNREADABLE: 'unreadable',
  TOO_BIG: 'too-big',
  TOTAL_LIMIT: 'total-limit',
  TOO_MANY: 'too-many',
  DUPLICATE: 'duplicate',
  BINARY: 'binary',
  NOT_UTF8: 'not-utf8',
  SECRET_FOUND: 'secret-found',
  BAD_PROJECT: 'bad-project',
})

export const refusal = (code, reason) => Object.freeze({ code, reason })

/** Refusals that can clear up by themselves (a file comes back, a program lets go), so trying again can help. */
export const WORTH_RETRYING = Object.freeze(
  new Set([Blocked.NOT_FOUND, Blocked.IN_USE, Blocked.NO_ACCESS, Blocked.CHANGED, Blocked.PROJECT_CHANGED, Blocked.UNREADABLE]),
)

/** A file-system error as a refusal. Only the error CODE is used: Node's messages include full paths. */
export function refusalForError(error) {
  switch (error?.code) {
    case 'ENOENT':
    case 'ENOTDIR':
      return refusal(Blocked.NOT_FOUND, 'There is no file with that name in this project.')
    case 'EBUSY':
      return refusal(Blocked.IN_USE, 'Another program has this file open right now. Close it there and try again.')
    case 'EACCES':
    case 'EPERM':
      return refusal(Blocked.NO_ACCESS, 'Windows did not allow the Workshop to read this file.')
    case 'EISDIR':
      return refusal(Blocked.NOT_A_FILE, 'That is a folder, not a file.')
    case 'ELOOP':
      return refusal(Blocked.LINK, 'That goes through a link, and ProjectGate never follows links.')
    case 'ENAMETOOLONG':
      return refusal(Blocked.INVALID_PATH, 'That path is too long.')
    default: {
      const code = typeof error?.code === 'string' && /^E[A-Z]+$/.test(error.code) ? error.code : 'unknown error'
      return refusal(Blocked.UNREADABLE, `The file could not be read (${code}).`)
    }
  }
}
