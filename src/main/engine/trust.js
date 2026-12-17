// A folder's trust, read and set with Code Puppy's own `/trust` command in a
// chat opened in that folder: the Workshop keeps no list of its own, and what
// she answers is the same in PowerShell. Code Puppy tells three states apart:
//   undecided  "This folder is untrusted, as every folder is until you decide."
//   declined   "This folder is untrusted."            (she said no)
//   trusted    "This folder is trusted."
// Untrusted folders still work: only instruction files and skills in them
// reach the model as the repository's, not hers.

export const TrustState = Object.freeze({ UNDECIDED: 'undecided', DECLINED: 'declined', TRUSTED: 'trusted', UNKNOWN: 'unknown' })

/** The state in Code Puppy's answer to `/trust` (UNKNOWN if it says something else, so nothing is asked on a guess). */
export function trustStateOf(text) {
  const said = String(text ?? '')
  if (/until you decide/i.test(said)) return TrustState.UNDECIDED
  if (/is trusted/i.test(said)) return TrustState.TRUSTED
  if (/is untrusted/i.test(said)) return TrustState.DECLINED
  return TrustState.UNKNOWN
}

// One idle chat per folder is enough to ask in: opening a new one for every question would pile them up.
const asking = new WeakMap() // engine -> Map(folder -> chat id)

async function ask(engine, folder, text, { fresh = false } = {}) {
  const chats = asking.get(engine) ?? asking.set(engine, new Map()).get(engine)
  if (fresh || !chats.has(folder)) chats.set(folder, await engine.newSession(folder))
  const { notice } = await engine.command(chats.get(folder), text)
  if (!notice) throw new Error('Code Puppy didn\u2019t answer about this folder.')
  return notice
}

/** Ask once more in a new chat if the old one is gone (Code Puppy was restarted since). */
const askAgain = async (engine, folder, text) => ask(engine, folder, text).catch(() => ask(engine, folder, text, { fresh: true }))

/** `engine`: an Engine (engine.js). Resolves to the folder's TrustState. */
export async function folderTrust(engine, folder) {
  return trustStateOf((await askAgain(engine, folder, '/trust')).text)
}

/** Trust (`yes`) or keep untrusted (`no`): Code Puppy remembers either, so it is not asked again. Resolves to the new TrustState. */
export async function decideFolderTrust(engine, folder, yes) {
  const notice = await askAgain(engine, folder, yes ? '/trust yes' : '/trust no')
  if (notice.level === 'error') throw new Error(notice.text)
  return yes ? TrustState.TRUSTED : TrustState.DECLINED
}
