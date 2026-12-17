// The window's calls about AI providers and the default projects folder. Every argument is checked here:
// the window is treated as untrusted input. Nothing a secret could travel through exists in this list:
// secrets are typed in the secure window (secret-window.js), whose own bridge is the only way in.
import { Channels } from '../../shared/channels.js'
import { ACCOUNT_NAME } from '../../shared/providers.js'
import { FriendlyError } from '../friendly-error.js'
import { GUIDED_COMMANDS } from './guided-console.js'
import { PLAN_KINDS } from './plans.js'
import { ensureProjectsFolder, sameFolder, suggestedProjectsFolder } from '../projects-folder.js'

const TROUBLE = 'Code Puppy couldn’t answer about its AI providers just now.'
const SIGN_IN_TROUBLE = 'That sign-in couldn’t be started. Nothing was changed.'
const MAX_DIALOG_ID = 200
const MAX_ANSWER = 500

/** The few fields a sign-in plan may take, each checked. */
function planParams(raw) {
  const params = {}
  if (raw === undefined || raw === null) return params
  if (typeof raw !== 'object') throw new TypeError('sign-in details must be an object')
  for (const key of ['provider', 'account']) {
    if (raw[key] === undefined) continue
    if (typeof raw[key] !== 'string' || raw[key].length > 64) throw new TypeError(`${key} must be a short name`)
    params[key] = raw[key]
  }
  if (raw.name !== undefined) {
    if (typeof raw.name !== 'string' || !ACCOUNT_NAME.test(raw.name)) throw new FriendlyError('Give the connection a short name: letters, numbers, dashes or underscores.')
    params.name = raw.name
  }
  return params
}

/**
 * `handle(channel, fn)` and `result(fn, fallback)` are the main IPC helpers (ipc.js). `documents`: the
 * Documents folder, where the suggested projects folder goes.
 */
export function registerProviderIpc({ handle, result, requireString, providers, flow, guided, profile, picker, documents, onProfileSaved }) {
  handle(Channels.GET_PROVIDERS, () => result(async () => ({ overview: await providers.overview() }), TROUBLE))

  handle(Channels.PROVIDER_CONNECT, (kind, raw) => {
    if (!PLAN_KINDS.includes(kind)) throw new TypeError('unknown sign-in')
    return result(async () => ({ flow: await providers.connect(kind, planParams(raw)) }), SIGN_IN_TROUBLE)
  })
  handle(Channels.AUTH_ANSWER, (id, value) => {
    requireString(id, 'dialog id', MAX_DIALOG_ID)
    if (value !== null) requireString(value, 'answer', MAX_ANSWER)
    return result(async () => ({ accepted: flow.answer(id, value) }), SIGN_IN_TROUBLE)
  })
  handle(Channels.AUTH_CANCEL, () => result(async () => ({ accepted: flow.cancel() }), ''))
  handle(Channels.AUTH_DISMISS, () => result(async () => (flow.dismiss(), {}), ''))
  handle(Channels.AUTH_REOPEN_LINK, () => result(async () => (flow.reopenLink(), {}), ''))

  handle(Channels.GUIDED_START, (kind) => {
    if (typeof kind !== 'string' || !Object.hasOwn(GUIDED_COMMANDS, kind)) throw new TypeError('unknown guided sign-in')
    return result(async () => ({ guided: await guided.start(kind) }), SIGN_IN_TROUBLE)
  })
  handle(Channels.GUIDED_CANCEL, () => result(async () => (guided.cancel(), guided.dismiss(), {}), ''))

  handle(Channels.SET_DEFAULT_MODEL, (model) => {
    requireString(model, 'model', 200)
    return result(async () => ({ said: (await providers.setDefaultModel(model)).said }), 'Code Puppy couldn’t switch models just now.')
  })

  /**
   * The default projects folder: only the suggested one (made on the spot, empty) or one picked in the Windows
   * picker, never a path the window typed. null clears it.
   */
  handle(Channels.SET_PROJECTS_FOLDER, (folder) =>
    result(async () => {
      if (folder === null) return { profile: profile.update({ projectsFolder: null }) }
      requireString(folder, 'folder', 1000)
      const suggested = suggestedProjectsFolder({ documents, workshopName: profile.get().workshopName })
      if (!picker.wasChosen(folder) && !sameFolder(folder, suggested)) throw new FriendlyError('Please choose the folder with the “Choose” button first.')
      const saved = profile.update({ projectsFolder: ensureProjectsFolder(folder) })
      onProfileSaved()
      return { profile: saved }
    }, 'The projects folder couldn’t be saved just now.'),
  )
  return () => {}
}
