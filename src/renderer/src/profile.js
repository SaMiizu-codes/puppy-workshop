import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { askMain } from './ask-main.js'

// The Workshop's profile in the window: its name, the puppy's short name,
// the owner's name, the accent colour, and whether the first-launch welcome
// is done (main/profile-store.js). Until it has loaded, the names are neutral.

const LOADING = Object.freeze({ workshopName: 'Workshop', puppyName: 'the puppy', ownerName: '', accent: 'periwinkle', firstLaunchDone: true, projectsFolder: null })

export const ProfileContext = createContext(LOADING)
export const useProfile = () => useContext(ProfileContext)
/** { save(changes, toCodePuppy), suggestedProjectsFolder, setProjectsFolder(folder|null) }: changing the profile from anywhere. */
export const ProfileActionsContext = createContext({ save: async () => ({ ok: false }), suggestedProjectsFolder: '', setProjectsFolder: async () => ({ ok: false }) })
export const useProfileActions = () => useContext(ProfileActionsContext)

/** "the puppy" -> "the puppy's"; "Nils" -> "Nils’" (as English writes it). */
export const possessive = (name) => (/s$/i.test(name) ? `${name}\u2019` : `${name}\u2019s`)

/** The names for interface text: { puppy, puppys (possessive), owner ('' when not set), workshop }. */
export function namesOf(profile) {
  return { puppy: profile.puppyName, puppys: possessive(profile.puppyName), owner: profile.ownerName ?? '', workshop: profile.workshopName }
}
export const useNames = () => namesOf(useProfile())

/** Load the profile, and keep the accent on the page. Returns { profile, loaded, save(changes, toCodePuppy) }. */
export function useProfileState() {
  const [profile, setProfile] = useState(LOADING)
  const [loaded, setLoaded] = useState(false)
  const [suggestedProjectsFolder, setSuggested] = useState('')
  useEffect(() => {
    askMain(() => window.workshop.getProfile(), { fallback: '' }).then((answer) => {
      if (answer.ok) {
        setProfile(answer.profile)
        setSuggested(answer.suggestedProjectsFolder ?? '')
      }
      setLoaded(true)
    })
  }, [])
  useEffect(() => {
    document.documentElement.dataset.accent = profile.accent
  }, [profile.accent])
  const save = useCallback(async (changes, toCodePuppy = false) => {
    const answer = await askMain(() => window.workshop.saveProfile(changes, toCodePuppy), { fallback: 'That couldn\u2019t be saved just now.' })
    if (answer.ok) {
      setProfile(answer.profile)
      if (answer.suggestedProjectsFolder) setSuggested(answer.suggestedProjectsFolder) // it is named after the Workshop
    }
    return answer
  }, [])
  const setProjectsFolder = useCallback(async (folder) => {
    const answer = await askMain(() => window.workshop.setProjectsFolder(folder), { fallback: 'That folder couldn\u2019t be saved just now.' })
    if (answer.ok) setProfile(answer.profile)
    return answer
  }, [])
  return { profile, loaded, save, suggestedProjectsFolder, setProjectsFolder }
}
