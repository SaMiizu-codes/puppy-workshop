import { useState } from 'react'
import { useProfile, useProfileActions } from '../profile.js'

/**
 * The default projects folder: where "start a brand-new project" makes its folder. The suggested folder is made on
 * the spot (empty); any other comes from the Windows folder picker. Nothing inside any folder is touched.
 */
export default function ProjectsFolderChoice({ onSaved }) {
  const { projectsFolder } = useProfile()
  const { suggestedProjectsFolder, setProjectsFolder } = useProfileActions()
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async (call) => {
    setBusy(true)
    const answer = await call()
    setBusy(false)
    setSaid(answer && !answer.ok ? answer.message : '')
    if (answer?.ok) onSaved?.(answer.profile.projectsFolder)
  }
  const chooseOther = () =>
    run(async () => {
      const picked = await window.workshop.pickFolder('projects-root')
      return picked ? setProjectsFolder(picked.folder) : null
    })

  return (
    <div className="projects-folder" data-testid="projects-folder">
      <p className="projects-folder__now" data-testid="projects-folder-now">
        {projectsFolder ? (
          <>
            New projects are made in <code>{projectsFolder}</code>
          </>
        ) : (
          'No folder chosen yet: you’ll be asked each time you start a project.'
        )}
      </p>
      <div className="projects-folder__actions">
        {suggestedProjectsFolder && projectsFolder !== suggestedProjectsFolder && (
          <button type="button" className="button button--send" disabled={busy} onClick={() => run(() => setProjectsFolder(suggestedProjectsFolder))} data-testid="projects-folder-suggested">
            Use <code>{suggestedProjectsFolder}</code>
          </button>
        )}
        <button type="button" className="button button--ghost" disabled={busy} onClick={chooseOther} data-testid="projects-folder-choose">
          Choose another folder…
        </button>
        {projectsFolder && (
          <button type="button" className="button button--ghost" disabled={busy} onClick={() => run(() => setProjectsFolder(null))} data-testid="projects-folder-clear">
            Ask me each time
          </button>
        )}
      </div>
      <p className="changes__note">The folder is created if it isn’t there yet, and stays empty until you start a project in it. Projects you already have stay where they are.</p>
      {said && <p className="changes__note" role="alert" data-testid="projects-folder-said">{said}</p>}
    </div>
  )
}
