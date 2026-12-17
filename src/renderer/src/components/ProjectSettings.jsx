import NativeSettings from './NativeSettings.jsx'
import { SettingsGear } from './WorkshopSettings.jsx'
import { useNames } from '../profile.js'

/**
 * The gear by the project's name: this project's folder and Code Puppy's own switches (permission mode, plan mode),
 * then the Workshop's own settings (AI providers, default model, projects folder, names). The Workshop adds no
 * rules of its own: what Code Puppy may do is decided by Code Puppy, exactly as in PowerShell. Always reachable,
 * even when the puppy can't connect.
 */
export default function ProjectSettings({ project, connection, conversationId = null }) {
  const { puppy } = useNames()
  return (
    <SettingsGear
      label={`${project.name} settings`}
      title={`${project.name} settings`}
      gearTestId="project-settings-gear"
      testId="project-settings"
      subtitle={
        <p className="workshop-dialog__subtitle project-settings__path" data-testid="project-path">
          <code>{project.path}</code>
        </p>
      }
    >
      <section className="project-settings__section">
        <h3 className="project-settings__heading">Where {puppy} works</h3>
        <p className="project-settings__hint">New chats in this project start in its folder, like starting Code Puppy there in PowerShell.</p>
      </section>
      <NativeSettings projectId={project.id} conversationId={conversationId} permissionMode={connection.permissionMode} disabled={connection.status !== 'ready'} />
    </SettingsGear>
  )
}
