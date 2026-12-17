import { useState } from 'react'
import FirstLaunch from './components/FirstLaunch.jsx'
import QuestionDialog from './components/QuestionDialog.jsx'
import { ProfileActionsContext, ProfileContext, useProfileState } from './profile.js'
import AuthDialog from './providers/AuthDialog.jsx'
import { ProvidersContext, useProvidersState } from './providers/useProviders.js'
import ChatScreen from './screens/ChatScreen.jsx'
import HomeScreen from './screens/HomeScreen.jsx'
import { usePuppy } from './usePuppy.js'

export default function App() {
  // The puppy lives here so the chat keeps listening while you're on the home screen.
  const puppy = usePuppy()
  const { profile, loaded, save, suggestedProjectsFolder, setProjectsFolder } = useProfileState()
  const providers = useProvidersState()
  const [project, setProject] = useState(null)
  const [permission] = puppy.permissions

  return (
    <ProfileContext.Provider value={profile}>
      <ProfileActionsContext.Provider value={{ save, suggestedProjectsFolder, setProjectsFolder }}>
        <ProvidersContext.Provider value={providers}>
      {project ? (
        <ChatScreen project={project} puppy={puppy} onBack={() => setProject(null)} onProjectChange={setProject} />
      ) : (
        <HomeScreen connection={puppy.connection} onOpen={setProject} onCheckAgain={puppy.reconnect} />
      )}
      {loaded && !profile.firstLaunchDone && <FirstLaunch profile={profile} onSave={save} connection={puppy.connection} onCheckAgain={puppy.reconnect} />}
      {permission && <QuestionDialog key={permission.id} request={permission} onAnswer={puppy.answerPermission} onStop={puppy.stop} />}
          <AuthDialog />
        </ProvidersContext.Provider>
      </ProfileActionsContext.Provider>
    </ProfileContext.Provider>
  )
}
